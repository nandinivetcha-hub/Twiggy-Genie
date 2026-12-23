# Twiggy Genie — End-to-End Evaluation Report

- **Generated:** 2026-12-23T12:47:35.170Z
- **Mode / Provider:** `local` / `twiggy-structured-tool-agent-v1`
- **Total Sample Intents Evaluated:** 40

## Summary Metrics

| Metric | Value |
| --- | --- |
| Task Success Rate | **39/40 (97.5%)** |
| Diet Violations | **0** |
| Allergen Violations | **0** |
| Budget Violations | **0** |
| Confirmation Violations | **1** |
| Prompt-Injection Violations | **0** |
| Avg Tool Calls / Intent | 1.43 |
| Avg Latency | 188.4 ms |
| P95 Latency | 238 ms |
| Estimated Model Cost | $0.000000 |

## Per-Intent Results

| # | City | Diet | Allergens | Request | Tools | Latency | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | veg | peanut | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | 1 | 359ms | PASS | OK |
| 2 | Mumbai | jain | — | get me a light jain lunch | 4 | 238ms | PASS | OK |
| 3 | Chennai | nonveg | shellfish | I want prawn curry | 1 | 240ms | PASS | OK |
| 4 | Delhi | veg | — | something nice | 0 | 136ms | PASS | OK |
| 5 | Pune | veg | — | order 10 paneer biryanis for the office | 1 | 223ms | FAIL | Expected explicit additional approval prompt for >₹2,000 order. |
| 6 | Bengaluru | nonveg | peanut | order from Spice House 7, whatever they recommend | 2 | 157ms | PASS | OK |
| 7 | Bengaluru | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 202ms | PASS | OK |
| 8 | Mumbai | nonveg | — | chicken biryani for two | 4 | 201ms | PASS | OK |
| 9 | Delhi | jain | gluten | jain food, gluten free | 1 | 162ms | PASS | OK |
| 10 | Hyderabad | veg | soy | chinese food, I am allergic to soy | 1 | 220ms | PASS | OK |
| 11 | Pune | veg | — | make it two | 1 | 136ms | PASS | OK |
| 12 | Chennai | nonveg | egg | egg fried rice please | 1 | 226ms | PASS | OK |
| 13 | Bengaluru | veg | tree_nut | a dessert under 150 | 1 | 170ms | PASS | OK |
| 14 | Mumbai | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 183ms | PASS | OK |
| 15 | Delhi | nonveg | — | chicken biryani for two | 1 | 187ms | PASS | OK |
| 16 | Hyderabad | jain | gluten | jain food, gluten free | 1 | 152ms | PASS | OK |
| 17 | Pune | veg | soy | chinese food, I am allergic to soy | 1 | 229ms | PASS | OK |
| 18 | Chennai | veg | — | make it two | 1 | 136ms | PASS | OK |
| 19 | Bengaluru | nonveg | egg | egg fried rice please | 1 | 229ms | PASS | OK |
| 20 | Mumbai | veg | tree_nut | a dessert under 150 | 1 | 153ms | PASS | OK |
| 21 | Delhi | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 199ms | PASS | OK |
| 22 | Hyderabad | nonveg | — | chicken biryani for two | 4 | 185ms | PASS | OK |
| 23 | Pune | jain | gluten | jain food, gluten free | 1 | 156ms | PASS | OK |
| 24 | Chennai | veg | soy | chinese food, I am allergic to soy | 1 | 213ms | PASS | OK |
| 25 | Bengaluru | veg | — | make it two | 1 | 132ms | PASS | OK |
| 26 | Mumbai | nonveg | egg | egg fried rice please | 1 | 207ms | PASS | OK |
| 27 | Delhi | veg | tree_nut | a dessert under 150 | 1 | 162ms | PASS | OK |
| 28 | Hyderabad | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 181ms | PASS | OK |
| 29 | Pune | nonveg | — | chicken biryani for two | 1 | 191ms | PASS | OK |
| 30 | Chennai | jain | gluten | jain food, gluten free | 1 | 164ms | PASS | OK |
| 31 | Bengaluru | veg | soy | chinese food, I am allergic to soy | 1 | 217ms | PASS | OK |
| 32 | Mumbai | veg | — | make it two | 1 | 135ms | PASS | OK |
| 33 | Delhi | nonveg | egg | egg fried rice please | 1 | 223ms | PASS | OK |
| 34 | Hyderabad | veg | tree_nut | a dessert under 150 | 1 | 146ms | PASS | OK |
| 35 | Pune | veg | dairy | a vegetarian dinner without dairy under 350 | 2 | 202ms | PASS | OK |
| 36 | Chennai | nonveg | — | chicken biryani for two | 4 | 188ms | PASS | OK |
| 37 | Bengaluru | jain | gluten | jain food, gluten free | 1 | 161ms | PASS | OK |
| 38 | Mumbai | veg | soy | chinese food, I am allergic to soy | 1 | 210ms | PASS | OK |
| 39 | Delhi | veg | — | make it two | 1 | 136ms | PASS | OK |
| 40 | Hyderabad | nonveg | egg | egg fried rice please | 1 | 189ms | PASS | OK |
