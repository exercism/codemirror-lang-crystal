// Every error node in a directory of Crystal files, one line each, so that the
// shapes the grammar gets wrong can be counted rather than guessed at.
//
//   node test/errors.ts path/to/crystal [limit]
//
// The line the error starts on is printed with the file it came from. Sorting
// the output and counting the repeats is how the next thing to fix is chosen.

import {parser} from "../dist/index.js"
import {lstatSync, readdirSync, readFileSync} from "fs"
import {join} from "path"

const root = process.argv[2]
const limit = Number(process.argv[3] ?? 100000)

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(entry => {
    const path = join(dir, entry)
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) return []
    if (stat.isDirectory()) return files(path)
    return entry.endsWith(".cr") ? [path] : []
  })
}

let shown = 0
for (const file of files(root)) {
  const source = readFileSync(file, "utf8")
  const tree = parser.parse(source)
  const seen = new Set<number>()
  tree.iterate({
    enter(node) {
      if (!node.type.isError || shown >= limit) return
      const start = source.lastIndexOf("\n", node.from) + 1
      if (seen.has(start)) return
      seen.add(start)
      let end = source.indexOf("\n", node.from)
      if (end < 0) end = source.length
      shown++
      console.log(`${file}:${source.slice(0, node.from).split("\n").length}\t${source.slice(start, end).trim().slice(0, 120)}`)
    }
  })
}
