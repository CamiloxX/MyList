import "server-only";

import { cache } from "react";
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

const NUMERIC_ID_RE = /^\d+$/;

function parsePositiveIntId(malId: string | number): number | null {
  if (typeof malId === "number") {
    return Number.isSafeInteger(malId) && malId > 0 ? malId : null;
  }
  const trimmed = malId.trim();
  if (!NUMERIC_ID_RE.test(trimmed)) return null;
  const id = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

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

const loadAnimeRelations = cache(async (id: number): Promise<JikanRelation[]> => {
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
});

/**
 * Immediate franchise neighbors of an anime (Prequel/Sequel/Side story/...).
 * Only SFW `ANIME` entries are kept (drops manga/novel). Empty array on any
 * failure — a title with no relations is the common, non-error case.
 * Deduplicated per render via React.cache.
 */
export async function getJikanAnimeRelations(malId: string | number): Promise<JikanRelation[]> {
  const id = parsePositiveIntId(malId);
  if (!id) return [];
  return loadAnimeRelations(id);
}

export type FranchiseNode = {
  malId: number;
  relationToParent: string | null;
  parentMalId: number | null;
};

// Bounded so a giant franchise (Fate, Gundam) can't fan out forever. AniList
// allows ~30-90 req/min so small concurrent frontier batches with short inter-batch
// pacing stay comfortably within rate limits while cutting sequential RTT waterfalls.
const MAX_NODES = 14;
const MAX_HOPS = 10;
const REL_BATCH_CONCURRENCY = 3;
const REL_DELAY_MS = 150;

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
 * loops). Processes frontier batches with bounded concurrency and stops network
 * expansion as soon as `MAX_NODES` entries are discovered.
 */
export async function traverseAnimeFranchise(originMalId: number): Promise<FranchiseNode[]> {
  if (!Number.isSafeInteger(originMalId) || originMalId <= 0) return [];

  const visited = new Set<number>([originMalId]);
  const queue: Array<{
    malId: number;
    parent: number | null;
    relation: string | null;
    hop: number;
  }> = [{ malId: originMalId, parent: null, relation: null, hop: 0 }];
  const nodes: FranchiseNode[] = [];

  while (queue.length > 0 && nodes.length < MAX_NODES) {
    if (visited.size >= MAX_NODES) {
      while (queue.length > 0 && nodes.length < MAX_NODES) {
        const cur = queue.shift();
        if (cur) {
          nodes.push({ malId: cur.malId, relationToParent: cur.relation, parentMalId: cur.parent });
        }
      }
      break;
    }

    const remaining = MAX_NODES - nodes.length;
    const batch = queue.splice(0, Math.min(REL_BATCH_CONCURRENCY, queue.length, remaining));
    for (const cur of batch) {
      nodes.push({ malId: cur.malId, relationToParent: cur.relation, parentMalId: cur.parent });
    }

    const toExpand = batch.filter((cur) => cur.hop < MAX_HOPS);
    if (toExpand.length === 0) continue;

    const relLists = await Promise.all(toExpand.map((cur) => getJikanAnimeRelations(cur.malId)));
    for (let i = 0; i < toExpand.length; i += 1) {
      const cur = toExpand[i];
      const rels = relLists[i];
      if (!cur || !rels) continue;
      for (const r of rels) {
        if (visited.size >= MAX_NODES) break;
        if (!FOLLOW.has(r.relation) || visited.has(r.malId)) continue;
        visited.add(r.malId);
        queue.push({ malId: r.malId, parent: cur.malId, relation: r.relation, hop: cur.hop + 1 });
      }
      if (visited.size >= MAX_NODES) break;
    }

    if (queue.length > 0 && nodes.length < MAX_NODES && visited.size < MAX_NODES) {
      await sleep(REL_DELAY_MS);
    }
  }
  return nodes;
}
