// Parses whatever is handed to it on the command line or on stdin and prints
// the tree, or the first line an error node starts on. Written for the loop
// between a corpus failure and the rule that explains it.
//
//   node test/snippet.ts 'x : UInt8[10]'
//   node test/snippet.ts --tree 'x.as(Int32)'

import {parser} from "../dist/index.js"
import {readFileSync} from "fs"

const args = process.argv.slice(2)
const wantTree = args[0] == "--tree"
const source = (wantTree ? args.slice(1) : args).join(" ") || readFileSync(0, "utf8")

const tree = parser.parse(source)
if (wantTree) console.log(tree.toString())

let errors = 0
tree.iterate({
  enter(node) {
    if (!node.type.isError) return
    errors++
    if (errors > 5) return
    const start = source.lastIndexOf("\n", node.from) + 1
    let end = source.indexOf("\n", node.from)
    if (end < 0) end = source.length
    console.log(`error at ${node.from}: ${JSON.stringify(source.slice(start, end))}`)
  }
})
console.log(errors ? `${errors} errors` : "clean")
