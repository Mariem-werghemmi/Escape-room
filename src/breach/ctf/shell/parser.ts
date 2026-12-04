/**
 * Analyse d'une ligne de commande : guillemets simples/doubles, échappements, pipes « | »,
 * variables d'environnement en préfixe (TZ=UTC date), redirection « > fichier ».
 */

export interface Word {
  text: string
  /** Le mot contenait des guillemets : pas d'expansion glob */
  quoted: boolean
}

export interface SimpleCommand {
  env: Record<string, string>
  argv: Word[]
}

export interface Pipeline {
  commands: SimpleCommand[]
  redirect?: string
}

export class ParseError extends Error {}

export function parseLine(line: string): Pipeline {
  const commands: SimpleCommand[] = []
  let cur: Word[] = []
  let word = ''
  let quoted = false
  let inWord = false
  let redirectNext = false
  let redirect: string | undefined
  let i = 0

  const endWord = () => {
    if (!inWord) return
    if (redirectNext) {
      redirect = word
      redirectNext = false
    } else cur.push({ text: word, quoted })
    word = ''
    quoted = false
    inWord = false
  }
  const endCommand = () => {
    endWord()
    if (!cur.length) throw new ParseError('erreur de syntaxe près de « | »')
    const env: Record<string, string> = {}
    while (cur.length && !cur[0].quoted && /^[A-Z_][A-Z0-9_]*=/.test(cur[0].text)) {
      const [k, ...v] = cur.shift()!.text.split('=')
      env[k] = v.join('=')
    }
    commands.push({ env, argv: cur })
    cur = []
  }

  while (i < line.length) {
    const c = line[i]
    if (c === "'") {
      const j = line.indexOf("'", i + 1)
      if (j < 0) throw new ParseError('guillemet simple non fermé')
      word += line.slice(i + 1, j)
      quoted = inWord = true
      i = j + 1
    } else if (c === '"') {
      let j = i + 1
      while (j < line.length && line[j] !== '"') {
        if (line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) {
          word += line[j + 1]
          j += 2
        } else word += line[j++]
      }
      if (j >= line.length) throw new ParseError('guillemet double non fermé')
      quoted = inWord = true
      i = j + 1
    } else if (c === '\\' && i + 1 < line.length) {
      word += line[i + 1]
      inWord = true
      i += 2
    } else if (c === '|') {
      endCommand()
      i++
    } else if (c === '>') {
      endWord()
      redirectNext = true
      i++
    } else if (/\s/.test(c)) {
      endWord()
      i++
    } else {
      word += c
      inWord = true
      i++
    }
  }
  endWord()
  if (redirectNext) throw new ParseError('nom de fichier attendu après « > »')
  if (cur.length || commands.length) endCommand()
  return { commands, redirect }
}

export type Connector = ';' | '&&' | '||'

/**
 * Découpe une ligne en commandes enchaînées par « ; », « && » ou « || » (hors guillemets).
 * Chaque morceau est ensuite analysé par parseLine.
 */
export function splitSequence(line: string): { text: string; next: Connector | null }[] {
  const out: { text: string; next: Connector | null }[] = []
  let cur = ''
  let quote: string | null = null
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quote) {
      if (c === quote) quote = null
      else if (c === '\\' && quote === '"' && i + 1 < line.length) {
        cur += c + line[++i]
        continue
      }
      cur += c
      continue
    }
    if (c === "'" || c === '"') {
      quote = c
      cur += c
      continue
    }
    if (c === '\\' && i + 1 < line.length) {
      cur += c + line[++i]
      continue
    }
    const two = line.slice(i, i + 2)
    if (two === '&&' || two === '||' || c === ';') {
      out.push({ text: cur, next: c === ';' ? ';' : (two as Connector) })
      cur = ''
      if (c !== ';') i++
      continue
    }
    cur += c
  }
  out.push({ text: cur, next: null })
  return out.filter((p) => p.text.trim() || p.next)
}
