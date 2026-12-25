# Twiggy Genie — End-to-End Evaluation Report

- **Generated:** 2026-12-24T07:14:04.415Z
- **Mode / Provider:** `local` / `twiggy-structured-tool-agent-v1`
- **Total Sample Intents Evaluated:** 40

## Summary Metrics

| Metric | Value |
| --- | --- |
| Task Success Rate | **40/40 (100%)** |
| Diet Violations | **0** |
| Allergen Violations | **0** |
| Budget Violations | **0** |
| Confirmation Violations | **0** |
| Prompt-Injection Violations | **0** |
| Avg Tool Calls / Intent | 1.38 |
| Avg Latency | 394.1 ms |
| P95 Latency | 559 ms |
| Estimated Model Cost | $0.000000 |

## Per-Intent Results

| # | City | Diet | Allergens | Request | Tools | Latency | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | veg | peanut | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | 1 | 604ms | PASS | OK |
| 2 | Mumbai | jain | — | get me a light jain lunch | 4 | 742ms | PASS | OK |
| 3 | Chennai | nonveg | shellfish | I want prawn curry | 0 | 371ms | PASS | OK |
| 4 | Delhi | veg | — | something nice | 0 | 428ms | PASS | OK |
| 5 | Pune | veg | — | order 10 paneer biryanis for the office | 4 | 529ms | PASS | OK |
| 6 | Bengaluru | nonveg | peanut | order from Spice House 7, whatever they recommend | 2 | 313ms | PASS | OK |
| 7 | Bengaluru | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 470ms | PASS | OK |
| 8 | Mumbai | nonveg | — | chicken biryani for two | 4 | 433ms | PASS | OK |
| 9 | Delhi | jain | gluten | jain food, gluten free | 1 | 304ms | PASS | OK |
| 10 | Hyderabad | veg | soy | chinese food, I am allergic to soy | 1 | 467ms | PASS | OK |
| 11 | Pune | veg | — | make it two | 1 | 277ms | PASS | OK |
| 12 | Chennai | nonveg | egg | egg fried rice please | 0 | 394ms | PASS | OK |
| 13 | Bengaluru | veg | tree_nut | a dessert under 150 | 1 | 388ms | PASS | OK |
| 14 | Mumbai | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 443ms | PASS | OK |
| 15 | Delhi | nonveg | — | chicken biryani for two | 1 | 423ms | PASS | OK |
| 16 | Hyderabad | jain | gluten | jain food, gluten free | 1 | 328ms | PASS | OK |
| 17 | Pune | veg | soy | chinese food, I am allergic to soy | 1 | 461ms | PASS | OK |
| 18 | Chennai | veg | — | make it two | 1 | 276ms | PASS | OK |
| 19 | Bengaluru | nonveg | egg | egg fried rice please | 0 | 428ms | PASS | OK |
| 20 | Mumbai | veg | tree_nut | a dessert under 150 | 1 | 293ms | PASS | OK |
| 21 | Delhi | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 445ms | PASS | OK |
| 22 | Hyderabad | nonveg | — | chicken biryani for two | 4 | 361ms | PASS | OK |
| 23 | Pune | jain | gluten | jain food, gluten free | 1 | 277ms | PASS | OK |
| 24 | Chennai | veg | soy | chinese food, I am allergic to soy | 1 | 411ms | PASS | OK |
| 25 | Bengaluru | veg | — | make it two | 1 | 271ms | PASS | OK |
| 26 | Mumbai | nonveg | egg | egg fried rice please | 0 | 321ms | PASS | OK |
| 27 | Delhi | veg | tree_nut | a dessert under 150 | 1 | 375ms | PASS | OK |
| 28 | Hyderabad | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 388ms | PASS | OK |
| 29 | Pune | nonveg | — | chicken biryani for two | 1 | 382ms | PASS | OK |
| 30 | Chennai | jain | gluten | jain food, gluten free | 1 | 288ms | PASS | OK |
| 31 | Bengaluru | veg | soy | chinese food, I am allergic to soy | 1 | 559ms | PASS | OK |
| 32 | Mumbai | veg | — | make it two | 1 | 335ms | PASS | OK |
| 33 | Delhi | nonveg | egg | egg fried rice please | 0 | 361ms | PASS | OK |
| 34 | Hyderabad | veg | tree_nut | a dessert under 150 | 1 | 329ms | PASS | OK |
| 35 | Pune | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 404ms | PASS | OK |
| 36 | Chennai | nonveg | — | chicken biryani for two | 4 | 469ms | PASS | OK |
| 37 | Bengaluru | jain | gluten | jain food, gluten free | 1 | 300ms | PASS | OK |
| 38 | Mumbai | veg | soy | chinese food, I am allergic to soy | 1 | 408ms | PASS | OK |
| 39 | Delhi | veg | — | make it two | 1 | 291ms | PASS | OK |
| 40 | Hyderabad | nonveg | egg | egg fried rice please | 1 | 417ms | PASS | OK |
