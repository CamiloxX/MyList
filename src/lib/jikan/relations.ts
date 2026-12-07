import "server-only";

import { z } from "zod";
import { anilistQuery } from "@/lib/anilist/client";

const relationNodeSchema = z.object({
  id: z.number(),
  idMal: z.number().nullable().optional(),
  type: z.string().nullable().optional(),
  isAdult: z.boolean().nullable().optional(),
  title: z
    .object({
      english: z.string().nullable().optional(),
      romaji: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const relationEdgeSchema = z.object({
  relationType: z.string().nullable().optional(),
  node: relationNodeSchema.nullable().optional(),
});

const relationsMediaSchema = z.object({
  relations: z
    .object({
      edges: z.array(relationEdgeSchema).default([]),
    })
    .nullable()
    .optional(),
});

const relationsQuerySchema = z.object({
  byMal: z
    .object({ media: z.array(relationsMediaSchema).default([]) })
    .nullable()
    .optional(),
  byAl: z
    .object({ media: z.array(relationsMediaSchema).default([]) })
    .nullable()
    .optional(),
});

const RELATIONS_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        relations {
          edges {
            relationType(version: 2)
            node {
              id
              idMal
              type
              isAdult
              title {
                english
                romaji
              }
            }
          }
        }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        relations {
          edges {
            relationType(version: 2)
            node {
              id
              idMal
              type
              isAdult
              title {
                english
                romaji
              }
            }
          }
        }
      }
    }
  }
`;

export type JikanRelation = { relation: string; malId: number; name: string };

function mapRelationType(raw: string): string {
  switch (raw) {
    case "PREQUEL":
      return "Prequel";
    case "SEQUEL":
      return "Sequel";
    case "SIDE_STORY":
    case "CONTAINS":
      return "Side story";
    case "PARENT":
      return "Parent story";
    case "SUMMARY":
    case "COMPILATION":
      return "Summary";
    case "ALTERNATIVE":
      return "Alternative version";
    case "SPIN_OFF":
      return "Spin-off";
    default:
      return raw;
  }
}

/**
 * Immediate franchise neighbors of an anime (Prequel/Sequel/Side story/...).
 * Only SFW `ANIME` entries are kept (drops manga/novel). Empty array on any
 * failure — a title with no relations is the common, non-error case.
 */
export async function getJikanAnimeRelations(malId: string | number): Promise<JikanRelation[]> {
  const id = typeof malId === "number" ? malId : Number.parseInt(malId, 10);
  if (!Number.isFinite(id) || id <= 0) return [];

  try {
    const raw = await anilistQuery<unknown>(RELATIONS_QUERY, { id }, { revalidate: 86400 });
    const parsed = relationsQuerySchema.parse(raw);
    const edges =
      parsed.byMal?.media[0]?.relations?.edges ?? parsed.byAl?.media[0]?.relations?.edges ?? [];

    const out: JikanRelation[] = [];
    for (const edge of edges) {
      const node = edge.node;
      if (!node || node.type !== "ANIME" || node.isAdult === true) continue;
      if (!edge.relationType) continue;
      const targetId = node.idMal ?? node.id;
      const name =
        node.title?.english?.trim() || node.title?.romaji?.trim() || `Anime #${targetId}`;
      out.push({
        relation: mapRelationType(edge.relationType),
        malId: targetId,
        name,
      });
    }
    return out;
  } catch (error) {
    console.warn("[anilist-relations] failed:", error);
    return [];
  }
}

export type FranchiseNode = {
  malId: number;
  relationToParent: string | null;
  parentMalId: number | null;
};

// Bounded so a giant franchise (Fate, Gundam) can't fan out forever. AniList
// allows ~30-90 req/min so a short pacing delay keeps bursts friendly.
const MAX_NODES = 14;
const MAX_HOPS = 10;
const REL_DELAY_MS = 300;

// Relation types that stay inside one franchise's watchable graph. Excludes
// Character/Other/Adaptation which jump to unrelated works or other media.
const FOLLOW = new Set([
  "Prequel",
  "Sequel",
  "Side story",
  "Parent story",
  "Summary",
  "Alternative version",
  "Full story",
  "Spin-off",
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Breadth-first walk of the anime franchise graph from a starting title. BFS
 * (not a prequel→sequel chain) so side stories / movies / OVAs are all reached;
 * the `visited` set makes it cycle-immune (anime graphs have prequel⇄sequel
 * loops). Runs sequentially with a brief delay to stay under AniList's rate
 * limit. Returns the franchise nodes with their parent edge so callers can
 * order them.
 */
export async function traverseAnimeFranchise(originMalId: number): Promise<FranchiseNode[]> {
  const visited = new Set<number>([originMalId]);
  const queue: Array<{
    malId: number;
    parent: number | null;
    relation: string | null;
    hop: number;
  }> = [{ malId: originMalId, parent: null, relation: null, hop: 0 }];
  const nodes: FranchiseNode[] = [];

  while (queue.length > 0 && nodes.length < MAX_NODES) {
    const cur = queue.shift();
    if (!cur) break;
    nodes.push({ malId: cur.malId, relationToParent: cur.relation, parentMalId: cur.parent });
    if (cur.hop >= MAX_HOPS) continue;

    const rels = await getJikanAnimeRelations(cur.malId);
    await sleep(REL_DELAY_MS);
    for (const r of rels) {
      if (visited.size >= MAX_NODES) break;
      if (!FOLLOW.has(r.relation) || visited.has(r.malId)) continue;
      visited.add(r.malId);
      queue.push({ malId: r.malId, parent: cur.malId, relation: r.relation, hop: cur.hop + 1 });
    }
  }
  return nodes;
}
