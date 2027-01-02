# TypeScript LSP

TypeScript/JavaScript language server for Claude Code. It follows the TypeScript version of the current workspace to provide code intelligence features like go-to-definition, find references, and error checking.

The plugin replaces `typescript-lsp@claude-plugins-official` to support TypeScript 7 projects and use the workspace's TypeScript version.

## Supported Extensions

`.ts`, `.tsx`, `.js`, `.jsx`, `.mts`, `.cts`, `.mjs`, `.cjs`

## Installation

Install TypeScript globally via npm:

```bash
npm install -g typescript
```

On macOS, you can use Homebrew instead:

```bash
brew install typescript
```

For TypeScript 6 or earlier, also install the TypeScript language server:

```bash
npm install -g typescript-language-server
```

## Requirements

The plugin starts the server from the nearest `node_modules/typescript`:

| TypeScript                   | Server                                 |
| ---------------------------- | -------------------------------------- |
| 7 or later                   | `tsc --lsp --stdio`                    |
| 6 or earlier                 | `typescript-language-server --stdio`   |
| Without project installation | Global `tsc --lsp --stdio`, 7 or later |

`typescript-lsp@claude-plugins-official` must be disabled because both plugins register the `typescript` server.

Claude's plugin cannot start in projects using TypeScript 7 because it requires `tsserver.js`, which is no longer included in the TypeScript package.

## More Information

- [TypeScript on npm](https://www.npmjs.com/package/typescript)
- [typescript-language-server on npm](https://www.npmjs.com/package/typescript-language-server)
