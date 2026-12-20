# WTD-71 — Score games by slug

## Query decisions

- Keep the ordered games questions query. [WTD-70](https://github.com/zdorovWork/wtd/issues/70) measured a 0.034 ms median with 16 questions and 5,000 games. This does not predict performance with thousands of questions.
- Read ordered (game_slug, tag_id) pairs from games_tag_links for scoring. Only games with at least one link participate. An untagged game still has a page. The existing primary key guarantees unique pairs and supports this order. A warm EXPLAIN ANALYZE returned 21,600 links in 2.01 ms with an index-only scan and zero heap fetches. No new index or migration is needed.
- Keep one score per slug. Start with the score for missing every tag and add twice the answer weight for each matching link. Count links among leaders once to compare question splits. Equal scores retain slug order. Equal splits retain question order.
- Fetch details for up to five ranked slugs in one query only for a recommendation. Order by position in the supplied array and reuse the links for the selected games' tags. Keep the single-game page query unchanged. The two reads assume a stable catalogue during a request.
- Movies now read ordered (movie_slug, tag_id) pairs from movies_tag_links and load details for up to five ranked slugs. Apply the same eligibility rule as games, excluding movies without links. Keep the single-movie page query unchanged.

## Local HTTP comparison

Compare compiled Nest servers on Node 24 against one isolated Docker PostgreSQL 16 database. The baseline was 71e9748. Repeat each seed game and its links 200 times in total. For the second catalogue add two links per game distributed evenly across 2,000 extra tags. Keep the same 16 questions. Run VACUUM ANALYZE before each catalogue. Alternate which server runs first in each sequential pair. Use five warm-up pairs and 30 measured pairs per history. The 15 answers alternate Yes and No starting with Yes in question position order. All paired JSON responses matched, including game order and tags.

|  Links | Distinct tags | Answers     | Baseline median / p95 (ms) | Slug scoring median / p95 (ms) |
| -----: | ------------: | ----------- | -------------------------: | -----------------------------: |
| 21,600 |            16 | None        |                66.9 / 93.9 |                    19.4 / 36.3 |
| 21,600 |            16 | Fantasy Yes |                65.7 / 87.5 |                    22.8 / 42.4 |
| 21,600 |            16 | 15          |               58.1 / 104.3 |                    22.3 / 28.7 |
| 31,600 |         2,016 | None        |               76.8 / 114.7 |                    26.9 / 47.5 |
| 31,600 |         2,016 | Fantasy Yes |                66.6 / 94.7 |                    26.4 / 43.1 |
| 31,600 |         2,016 | 15          |                68.9 / 86.3 |                    29.2 / 36.4 |

The comparison measures the combined query and engine changes. It does not isolate their individual contributions or explain the earlier 312 ms median. Each request still transfers all links. Measure again for denser catalogues or a remote database.


## Movies comparison

Use the same baseline, runtime, database version, warm-up, repetition count and alternating HTTP pairs as the games comparison. Repeat each of 25 seeded movies 200 times. The initial catalogue has 16,800 links and 16 linked tags. One seed movie has no tags, so the initial catalogue contains 200 untagged movies. The baseline includes all 5,000 movies, while the new version includes 4,800. This intentional eligibility change can affect recommendations for other answer histories.

For the second catalogue add two links per movie, evenly across 2,000 extra tags. Both versions then include all 5,000 movies, with 26,800 links and 2,016 tags. All six histories produced identical JSON responses across versions. The 15-answer history alternates Yes and No in movie question position order. The first-answer history is Dark tone Yes.

|  Links |  Tags | Answers       | Baseline median / p95 (ms) | Slug scoring median / p95 (ms) |
| -----: | ----: | ------------- | -------------------------: | -----------------------------: |
| 16,800 |    16 | None          |                67.5 / 96.5 |                    21.9 / 32.9 |
| 16,800 |    16 | Dark tone Yes |                52.2 / 94.6 |                    19.0 / 30.8 |
| 16,800 |    16 | 15            |                50.2 / 75.4 |                    21.6 / 41.7 |
| 26,800 | 2,016 | None          |               80.2 / 119.8 |                    27.0 / 45.0 |
| 26,800 | 2,016 | Dark tone Yes |                60.8 / 80.0 |                    24.8 / 31.8 |
| 26,800 | 2,016 | 15            |                58.5 / 96.4 |                    28.0 / 32.9 |

Movie measurements support the same query change. Cross-category timings come from separate runs and different payloads and link counts. These are local synthetic measurements, with no concurrent load.
