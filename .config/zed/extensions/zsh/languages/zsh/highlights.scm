(comment) @comment

[
  (string)
  (raw_string)
  (ansi_c_string)
  (translated_string)
  (heredoc_body)
  (heredoc_start)
  (heredoc_end)
] @string

(regex) @string.regex

(command_name) @function

(function_definition
  name: (word) @function)

(variable_name) @variable

(special_variable_name) @variable.special

[
  "case"
  "declare"
  "do"
  "done"
  "elif"
  "else"
  "esac"
  "export"
  "fi"
  "for"
  "function"
  "if"
  "in"
  "local"
  "readonly"
  "select"
  "then"
  "typeset"
  "unset"
  "unsetenv"
  "until"
  "while"
] @keyword

[
  (number)
  (file_descriptor)
] @number

[
  (command_substitution)
  (process_substitution)
  (expansion)
  (simple_expansion)
  (arithmetic_expansion)
] @embedded

[
  "!"
  "!="
  "&"
  "&&"
  "&>"
  "&>>"
  "+="
  "<"
  "<<"
  "<<<"
  "="
  "=="
  "=~"
  ">"
  ">&"
  ">>"
  ">|"
  "|"
  "|&"
  "||"
] @operator

[
  ";"
  ";;"
] @punctuation.delimiter

[
  "$("
  "${"
  "("
  ")"
  "(("
  "))"
  "["
  "]"
  "[["
  "]]"
  "{"
  "}"
] @punctuation.bracket

(command
  argument: (word) @constant
  (#match? @constant "^-"))
