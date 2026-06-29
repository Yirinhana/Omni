# Novel Studio Architecture

Omni-Factory should behave like a web-novel production studio, not only a chain of isolated factories. The main workflow should keep one clear spine:

1. Inspiration becomes a reader promise.
2. The reader promise becomes a setting bible and character bible.
3. The bible becomes a long outline, volume outline, and chapter plan.
4. Chapter plans become draft chapters with continuity updates.
5. Draft chapters become refined publishable text.
6. Publishable chapters become AI comic/drama scene prompts.

## Production Roles

| Role | Purpose | Default Use |
| --- | --- | --- |
| `analyst` | Topic, market fit, reader promise, risk | Seed shaping |
| `worldbuilder` | Setting bible, character bible, rules | Canon management |
| `planner` | Volume and chapter planning | Outline generation |
| `continuity` | Timeline, character state, foreshadowing | Cross-chapter guard |
| `chronicler` | Chapter prose | Main drafting |
| `editor` | Style, readability, platform tone | Refinement |
| `auditor` | Quality review, AI smell, logic | Approval gate |
| `comicAdapter` | Chapter to comic/drama scene script | Adaptation |
| `storyboarder` | Shot list, framing, action beats | Visual planning |
| `visualPromptDesigner` | Image/video prompts | AI media generation |

All production roles must remain model-configurable. A role is not only a label: the Rust router must resolve it to the saved `factory_config.json` entry or a sensible default.

## User Control Gates

The user should be asked to confirm:

- Work direction before long-form planning.
- Setting bible before chapter generation.
- Short pilot chapter batch before very large targets.
- Chapter approval before export or comic adaptation.
- Character appearance and visual style before batch prompt generation.

## Project Profile

`studio_project_profile.json` is the user-editable production profile for the whole work. It stores platform, genre, reader promise, target length, pilot batch size, update cadence, taboos, writing style, and comic visual style.

Generation features should read this profile before asking a model to produce long-form content or comic prompts. The profile is the user's coarse but explicit control surface: it turns "write me a web novel" into concrete production constraints the system can carry across factories.

## Artifacts

The app should expose generated files inside the UI so users can understand current state:

- `script_factory_state.json`
- `outline_for_production.json`
- `production_factory_state.json`
- `publishing_state.json`
- `production_chapters.json`
- `refinery_state.json`
- `comic_prompt_state.json`
- `studio_project_profile.json`

The current `创作中台` page is the first control surface for this: it shows the production spine, role-model matrix, and generated artifact previews.
