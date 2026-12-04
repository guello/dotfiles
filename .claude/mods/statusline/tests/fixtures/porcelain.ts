/** `git status --porcelain=v2 --branch` with one file of each kind of change. */
export const PORCELAIN = [
  '# branch.oid 1234567890abcdef1234567890abcdef12345678',
  '# branch.head fix/editor',
  '# branch.upstream origin/fix/editor',
  '1 M. N... 100644 100644 100644 aaa bbb staged.ts',
  '1 .M N... 100644 100644 100644 aaa aaa modified.ts',
  '1 MM N... 100644 100644 100644 aaa bbb both.ts',
  '1 .D N... 100644 100644 000000 aaa aaa deleted.ts',
  '1 A. N... 000000 100644 100644 000 bbb added.ts',
  '2 R. N... 100644 100644 100644 aaa aaa R100 new.ts\told.ts',
  '',
].join('\n')
