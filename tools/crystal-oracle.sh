#!/bin/sh
# Crystal's own formatter as a syntax oracle, for `lezer-survey clean`.
#
# `crystal tool format --check` parses a file and says whether the text it
# would write back differs from the text it read. A file it cannot parse is
# reported as a syntax error, and that is the only answer this asks for: a file
# that parses and is spelled some other way than the formatter spells it is
# Crystal, and turning it down would be a house style deciding what the
# language is.
#
# Crystal parses a macro body without expanding it, so it turns down far less
# than a compiler would. That is the right side to err on here: what a macro
# builds depends on the rest of the program, and a highlighter has one file.
set -u
file=$1
out=$(timeout 60 crystal tool format --check "$file" 2>&1)
case $out in
  *"syntax error"*)
    printf 'crystal: shape error\n%s\n' "$out"
    exit 1 ;;
esac
exit 0
