import { z } from "zod";

export const creditRouteParamsSchema = z.object({
  source: z.enum(["tmdb", "anilist"]),
  entityKind: z.enum(["person", "company", "network", "studio"]),
  entityId: z.string().regex(/^\d+$/),
});

export type CreditRouteParams = z.infer<typeof creditRouteParamsSchema>;

const tmdbCreditCastItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  character: z.string().nullable().optional(),
  profile_path: z.string().nullable().optional(),
  order: z.number().nullable().optional(),
});

const tmdbAggregateCastItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  profile_path: z.string().nullable().optional(),
  order: z.number().nullable().optional(),
  roles: z
    .array(
      z.object({
        character: z.string().nullable().optional(),
      }),
    )
    .default([]),
});

const tmdbCrewItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  job: z.string().nullable().optional(),
});

const tmdbNamedEntitySchema = z.object({
  id: z.number(),
  name: z.string(),
  logo_path: z.string().nullable().optional(),
});

export const tmdbMovieWithCreditsSchema = z.object({
  id: z.number(),
  production_companies: z.array(tmdbNamedEntitySchema).default([]),
  credits: z
    .object({
      cast: z.array(tmdbCreditCastItemSchema).default([]),
      crew: z.array(tmdbCrewItemSchema).default([]),
    })
    .optional(),
});
export type TmdbMovieWithCredits = z.infer<typeof tmdbMovieWithCreditsSchema>;

export const tmdbTvWithCreditsSchema = z.object({
  id: z.number(),
  created_by: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
      }),
    )
    .default([]),
  networks: z.array(tmdbNamedEntitySchema).default([]),
  production_companies: z.array(tmdbNamedEntitySchema).default([]),
  aggregate_credits: z
    .object({
      cast: z.array(tmdbAggregateCastItemSchema).default([]),
    })
    .optional(),
  credits: z
    .object({
      cast: z.array(tmdbCreditCastItemSchema).default([]),
      crew: z.array(tmdbCrewItemSchema).default([]),
    })
    .optional(),
});
export type TmdbTvWithCredits = z.infer<typeof tmdbTvWithCreditsSchema>;

const tmdbPersonCreditWorkSchema = z.object({
  id: z.number(),
  media_type: z.enum(["movie", "tv", "person"]).optional(),
  title: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  poster_path: z.string().nullable().optional(),
  release_date: z.string().nullable().optional(),
  first_air_date: z.string().nullable().optional(),
  vote_average: z.number().nullable().optional(),
  vote_count: z.number().nullable().optional(),
  popularity: z.number().nullable().optional(),
  character: z.string().nullable().optional(),
  job: z.string().nullable().optional(),
});

export const tmdbPersonDetailSchema = z.object({
  id: z.number(),
  name: z.string(),
  biography: z.string().nullable().optional(),
  profile_path: z.string().nullable().optional(),
  known_for_department: z.string().nullable().optional(),
  place_of_birth: z.string().nullable().optional(),
  combined_credits: z
    .object({
      cast: z.array(tmdbPersonCreditWorkSchema).default([]),
      crew: z.array(tmdbPersonCreditWorkSchema).default([]),
    })
    .optional(),
});
export type TmdbPersonDetail = z.infer<typeof tmdbPersonDetailSchema>;

export const tmdbCompanyOrNetworkSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable().optional(),
  headquarters: z.string().nullable().optional(),
  origin_country: z.string().nullable().optional(),
  logo_path: z.string().nullable().optional(),
});

const anilistStaffNodeSchema = z.object({
  id: z.number(),
  name: z
    .object({
      full: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  image: z
    .object({
      medium: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const anilistCharacterEdgeSchema = z.object({
  role: z.string().nullable().optional(),
  node: z
    .object({
      id: z.number(),
      name: z
        .object({
          full: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
      image: z
        .object({
          medium: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
  voiceActors: z.array(anilistStaffNodeSchema).default([]),
});

export const anilistMediaCreditsNodeSchema = z.object({
  id: z.number(),
  studios: z
    .object({
      nodes: z
        .array(
          z.object({
            id: z.number(),
            name: z.string(),
          }),
        )
        .default([]),
    })
    .nullable()
    .optional(),
  staff: z
    .object({
      edges: z
        .array(
          z.object({
            role: z.string().nullable().optional(),
            node: anilistStaffNodeSchema.nullable().optional(),
          }),
        )
        .default([]),
    })
    .nullable()
    .optional(),
  characters: z
    .object({
      edges: z.array(anilistCharacterEdgeSchema).default([]),
    })
    .nullable()
    .optional(),
});
export type AnilistMediaCreditsNode = z.infer<typeof anilistMediaCreditsNodeSchema>;

export const anilistDualCreditsResponseSchema = z.object({
  byMal: z
    .object({
      media: z.array(anilistMediaCreditsNodeSchema).default([]),
    })
    .nullable()
    .optional(),
  byAl: z
    .object({
      media: z.array(anilistMediaCreditsNodeSchema).default([]),
    })
    .nullable()
    .optional(),
});

const anilistWorkSummarySchema = z.object({
  id: z.number(),
  idMal: z.number().nullable().optional(),
  type: z.string().nullable().optional(),
  isAdult: z.boolean().nullable().optional(),
  popularity: z.number().nullable().optional(),
  averageScore: z.number().nullable().optional(),
  title: z
    .object({
      romaji: z.string().nullable().optional(),
      english: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  startDate: z
    .object({
      year: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  coverImage: z
    .object({
      large: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export const anilistStaffDetailResponseSchema = z.object({
  Staff: z
    .object({
      id: z.number(),
      name: z
        .object({
          full: z.string().nullable().optional(),
          native: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
      description: z.string().nullable().optional(),
      primaryOccupations: z.array(z.string()).nullable().optional(),
      image: z
        .object({
          large: z.string().nullable().optional(),
          medium: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
      characterMedia: z
        .object({
          edges: z
            .array(
              z.object({
                characters: z
                  .array(
                    z.object({
                      name: z
                        .object({
                          full: z.string().nullable().optional(),
                        })
                        .nullable()
                        .optional(),
                    }),
                  )
                  .nullable()
                  .optional(),
                node: anilistWorkSummarySchema.nullable().optional(),
              }),
            )
            .default([]),
        })
        .nullable()
        .optional(),
      staffMedia: z
        .object({
          edges: z
            .array(
              z.object({
                staffRole: z.string().nullable().optional(),
                node: anilistWorkSummarySchema.nullable().optional(),
              }),
            )
            .default([]),
        })
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
});

export const anilistStudioDetailResponseSchema = z.object({
  Studio: z
    .object({
      id: z.number(),
      name: z.string(),
      isAnimationStudio: z.boolean().nullable().optional(),
      media: z
        .object({
          nodes: z.array(anilistWorkSummarySchema).default([]),
        })
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
});
