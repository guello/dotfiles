import type { EngineInterface } from 'claude-code'

export type Message = { role: 'user' | 'assistant'; text: string }
export type Preview = { id: string; title: string; detail: string; messages: Message[] | null }

const PREVIEW_SCRIPT = String.raw`
my $text = qr/"text":"((?:[^"\\]|\\.){1,12000})/;
for my $n (0 .. $#ARGV) {
  open(my $file, "<:raw", $ARGV[$n]) or next;
  my ($prompt, @answers);
  for my $size (262144, 4194304) {
    seek($file, -$size, 2) or seek($file, 0, 0);
    read($file, my $data, $size);
    ($prompt, @answers) = ();
    for (split /\n/, $data) {
      next if index($_, "\"isSidechain\":true") >= 0;
      if (index($_, "\"type\":\"user\"") >= 0) {
        next if index($_, "\"isMeta\":true") >= 0 || index($_, "\"isCompactSummary\":true") >= 0 || index($_, "\"tool_result\"") >= 0;
        next unless /"content":"((?:[^"\\]|\\.){1,12000})/ || /$text/;
        my $found = $1;
        next if $found =~ /^\s*</;
        ($prompt, @answers) = ($found);
      } elsif (index($_, "\"type\":\"assistant\"") >= 0 && /"type":"text",$text/) {
        push @answers, $1;
        shift @answers if @answers > 8;
      }
    }
    last if defined $prompt || $size > -s $file;
  }
  print "$n\tuser\t$prompt\n" if defined $prompt;
  print "$n\tassistant\t$_\n" for @answers;
}`

function readText(source: string) {
  try {
    return (JSON.parse('"' + source.replace(/\\u[0-9a-f]{0,3}$/i, '') + '"') as string).trim()
  } catch {
    return ''
  }
}

export async function readPreviews($: EngineInterface, transcripts: string[]) {
  const previews: Message[][] = transcripts.map(() => [])
  const { stdout } = await $.process.run(['/usr/bin/perl', '-e', PREVIEW_SCRIPT, ...transcripts])
  for (const line of stdout.split('\n')) {
    const [index, role, source = ''] = line.split('\t')
    const text = readText(source)
    if (text && (role === 'user' || role === 'assistant'))
      previews[Number(index)]?.push({ role, text })
  }
  return previews
}

export function layPreview(messages: Message[] | undefined, width: number, height: number) {
  if (!messages) return null
  let rows = 0
  let first = messages.length
  while (first > 0 && rows < height) {
    first -= 1
    for (const line of messages[first]!.text.split('\n'))
      rows += Math.ceil(line.length / width) || 1
  }
  return messages.slice(first)
}
