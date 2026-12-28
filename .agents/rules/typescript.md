# TypeScript and React

The repository configuration wins where it defines a rule. These lines apply where it is silent.

## TypeScript

- At module scope, define named functions with `function` declarations, React components included.
- Inside a function body, define helpers and handlers as `const` arrows.
- Keep an arrow for a function typed by its variable: `const onSave: Handler = () => {}`.
- Omit return types unless needed: type predicates, `asserts` signatures, bodiless signatures, and exports whose type `tsc` cannot name.
- Import across modules through the configured path alias. Import inside a module through a relative path.

## Tests

- Prove a change with a run. When a run cannot show it, use a temporary test in the scratch folder.
- Keep a test only for a silent, costly defect that a type check, a lint rule, or one run cannot catch.
- A fixed bug gets a permanent test only when it recurred.
- Keep one case per branch. In the report, name each kept test and the risk that it guards.

## React and Next.js

- Refer to React types through the global `React` namespace, such as `React.ComponentProps<'button'>`. Never import React or its types.
- Keep fetched data in TanStack Query, SWR, or RSC props. Never copy it into a client store or state.
- In Next.js, keep only framework-owned files in `app/`. Components and helpers go in the shared layers, also with one consumer.

## Project setup

- For a new project, use pnpm through Corepack.
- For repository Git hooks, use plain scripts in `.githooks/` with `core.hooksPath` set by `prepare`.
- Use lefthook only when the pre-commit takes more than 5s or a hook must run only on changed paths.
- Set each `$schema` to the schema file in `node_modules`, to match the installed version. Use a URL only when no installed package has one.
- Without a configured formatter, use oxfmt for JS, TS, CSS, and JSON.

## Dependencies

- Before you add a dependency, run `npm view <name> name version time.modified repository.url`.
- Add a dependency only when its registry repository matches the project that you want. Never add a name from memory.
- When the release-age gate blocks an install, pin an older version or wait. Never lower `minimumReleaseAge` or add a `minimumReleaseAgeExclude` entry.
