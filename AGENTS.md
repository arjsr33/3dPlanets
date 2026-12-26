# Working on Cosmos3D

This guide applies to the repository root and its subdirectories. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

- Use the Node version in `.nvmrc` and install with `npm ci`. Run `npm run dev` for a live development build.
- Keep React controls in `src/explorer.tsx` and related components, with view state in `src/view.ts`. Leave frame-by-frame camera and rendering work outside React.
- Preserve shareable hashes in `src/routes.ts`. Register new destinations in the runtime and in `tools/search-build.ts`. Check the result from a cold start, after switching scales and on Back.
- Cite primary sources, units, frame, epoch, uncertainty and usage terms. Label host distances, estimates and reconstructions. Preserve embedded notices. Update [credits](ATTRIBUTION.md) for new sources.
- Put focused regression tests in `tests/`. Run `npm test`, `npm run build`, `npm run check:release` and `npm run check:browser`. Inspect keyboard, touch, small screens, reduced motion and the text catalogue when changing the interface.
- Keep generated output, personal notes, raw downloads, benchmarks, credentials and editor settings outside commits. The checked-in scientific inputs are required for a clean build.
- Never expose deployment secrets to contributed code. Keep actions pinned to reviewed commits. Do not deploy or change production settings as part of a contributor PR.
- Use a fork and a focused branch. Summarise changes, sources, tests and limitations in your PR. Report suspected security issues privately using [SECURITY.md](SECURITY.md).
