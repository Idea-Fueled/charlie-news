/**
 * Geographical Relevance Validation for Property News Australia
 * Ensures only Australian property-related news (or international news with
 * a clear, direct, and verifiable impact on the Australian property market)
 * is selected for article generation and saved to the Payload CMS Review Queue.
 */

import type { RawRssStory } from './rss'
import type { ArticleSectionContent } from './lexical'

export interface GeoValidationResult {
  isEligible: boolean
  primaryLocation: 'Australia' | 'International (AU Impact)' | 'International' | 'Unclear'
  auSignals: string[]
  intlSignals: string[]
  reason: string
}

// Case-insensitive Australian geographical, institutional, and property-specific terms
const AU_CI_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Australia', regex: /\baustralia(?:n|ns)?\b/i },
  { label: 'Aussie', regex: /\baussie\b/i },
  { label: 'New South Wales', regex: /\bnew south wales\b/i },
  { label: 'Victoria', regex: /\bvictoria(?:n)?\b/i },
  { label: 'Queensland', regex: /\bqueensland(?:er|ers)?\b/i },
  { label: 'Western Australia', regex: /\bwestern australia\b/i },
  { label: 'South Australia', regex: /\bsouth australia\b/i },
  { label: 'Tasmania', regex: /\btasmania(?:n)?\b/i },
  { label: 'Northern Territory', regex: /\bnorthern territory\b/i },
  { label: 'Australian Capital Territory', regex: /\baustralian capital territory\b/i },
  { label: 'Sydney', regex: /\bsydney\b/i },
  { label: 'Melbourne', regex: /\bmelbourne\b/i },
  { label: 'Brisbane', regex: /\bbrisbane\b/i },
  { label: 'Perth', regex: /\bperth\b/i },
  { label: 'Adelaide', regex: /\badelaide\b/i },
  { label: 'Hobart', regex: /\bhobart\b/i },
  { label: 'Darwin', regex: /\bdarwin\b/i },
  { label: 'Canberra', regex: /\bcanberra\b/i },
  { label: 'Gold Coast', regex: /\bgold coast\b/i },
  { label: 'Sunshine Coast', regex: /\bsunshine coast\b/i },
  { label: 'Geelong', regex: /\bgeelong\b/i },
  { label: 'Newcastle', regex: /\bnewcastle\b/i },
  { label: 'Wollongong', regex: /\bwollongong\b/i },
  { label: 'Parramatta', regex: /\bparramatta\b/i },
  { label: 'Toowoomba', regex: /\btoowoomba\b/i },
  { label: 'Byron Bay', regex: /\bbyron bay\b/i },
  { label: 'Bondi', regex: /\bbondi\b/i },
  { label: 'Illawarra', regex: /\billawarra\b/i },
  { label: 'Hunter Valley', regex: /\bhunter valley\b/i },
  { label: 'Mornington', regex: /\bmornington\b/i },
  { label: 'Reserve Bank of Australia', regex: /\b(?:reserve bank of australia|rba)\b/i },
  { label: 'APRA', regex: /\bapra\b/i },
  { label: 'ASIC', regex: /\basic\b/i },
  { label: 'ABS', regex: /\baustralian bureau of statistics\b/i },
  { label: 'CoreLogic/PropTrack', regex: /\b(?:corelogic|proptrack)\b/i },
  { label: 'First Home Guarantee', regex: /\bfirst home guarantee\b/i },
  { label: 'Help to Buy', regex: /\bhelp to buy\b/i },
  { label: 'Negative Gearing', regex: /\bnegative gearing\b/i },
  { label: 'Strata/Body Corporate', regex: /\b(?:strata|body corporate)\b/i },
  { label: 'VCAT/NCAT/QCAT', regex: /\b(?:vcat|ncat|qcat)\b/i },
  { label: 'FIRB', regex: /\bfirb\b/i },
  { label: 'National Construction Code', regex: /\bnational construction code\b/i },
  { label: 'Australian Developers/Industry', regex: /\b(?:lendlease|mirvac|stockland|dexus|investa|ingenia|housing australia|property council|master builders|commbank|commonwealth bank|westpac|bendigo bank|macquarie bank|the block)\b/i },
  { label: 'Australian Policy Figures', regex: /\b(?:albanese|jim chalmers|chris minns|jacinta allan)\b/i },
  { label: 'AUD', regex: /\b(?:aud|a\$)\b/i },
]

// Case-sensitive Australian state/territory abbreviations & acronyms
const AU_CS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'NSW', regex: /\bNSW\b/ },
  { label: 'VIC', regex: /\bVIC\b/ },
  { label: 'QLD', regex: /\bQLD\b/ },
  { label: 'WA', regex: /\bWA\b/ },
  { label: 'SA', regex: /\bSA\b/ },
  { label: 'TAS', regex: /\bTAS\b/ },
  { label: 'ACT', regex: /\bACT\b/ },
  { label: 'NT', regex: /\bNT\b/ },
  { label: 'ABS', regex: /\bABS\b/ },
  { label: 'NCC', regex: /\bNCC\b/ },
  { label: 'HIA', regex: /\bHIA\b/ },
  { label: 'REIA/REIV/REINSW', regex: /\b(?:REIA|REIV|REINSW)\b/ },
  { label: 'ANZ/NAB/CBA', regex: /\b(?:ANZ|NAB|CBA)\b/ },
]

// Case-insensitive international countries, cities, and foreign housing/financial institutions
const INTL_CI_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'United Kingdom', regex: /\b(?:united kingdom|britain|british|(?<!new )england|scotland|scottish|(?<!new south )wales|welsh)\b/i },
  { label: 'UK Cities', regex: /\b(?:london|manchester|birmingham|edinburgh|glasgow|bristol|cardiff|leeds|cotswolds|yorkshire)\b/i },
  { label: 'United States', regex: /\b(?:united states|u\.s\.a?\.?|american(?!-inspired)|america)\b/i },
  { label: 'US Cities/States', regex: /\b(?:new york|manhattan|brooklyn|los angeles|beverly hills|california(?!\s+bungalow)|texas|florida|miami|chicago|san francisco|seattle|boston|austin|washington dc|hamptons|aspen|malibu)\b/i },
  { label: 'Canada', regex: /\b(?:canada|canadian|toronto|vancouver|ontario|montreal|calgary|ottawa|british columbia)\b/i },
  { label: 'New Zealand', regex: /\b(?:new zealand|auckland|wellington|christchurch|queenstown)\b/i },
  { label: 'Europe/Asia/Middle East', regex: /\b(?:ireland|dublin|france|paris(?!\s+plaster)|germany|berlin|munich|italy|rome|milan|spain|madrid|barcelona|portugal|lisbon|switzerland|zurich|japan|tokyo|china|beijing|shanghai|singapore|hong kong|dubai|uae|india|mumbai|delhi|mexico)\b/i },
  { label: 'Bank of England', regex: /\b(?:bank of england|boe)\b/i },
  { label: 'Federal Reserve', regex: /\b(?:federal reserve|us fed|the fed|fomc|wall street|white house|downing street|westminster)\b/i },
  { label: 'UK/US Property Platforms & Terms', regex: /\b(?:rightmove|zoopla|zillow|redfin|realtor\.com|fannie mae|freddie mac|stamp duty land tax|sdlt|council tax|401k|section 8)\b/i },
  { label: 'Foreign Currency', regex: /\b(?:gbp|usd|cad|eur)\b/i },
  { label: 'Foreign Currency Symbol', regex: /(?:£|€|us\$|c\$)/i },
]

// Case-sensitive international acronyms (avoids matching lowercase 'us' or 'uk' substrings)
const INTL_CS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'UK', regex: /\bUK\b/ },
  { label: 'US', regex: /\bUS\b/ },
  { label: 'USA', regex: /\bUSA\b/ },
  { label: 'NYC', regex: /\bNYC\b/ },
  { label: 'HOA', regex: /\bHOA\b/ },
]

// Direct Australian impact connectors when an international story is mentioned
const AU_IMPACT_CONNECTORS =
  /\b(?:australian?\s+(?:property|housing|homeowners?|buyers?|renters?|mortgages?|rates?|market|economy|builders?|construction)|rba|reserve bank of australia|impact on australia|australia(?:'s|n)?\s+(?:cash rate|housing|property))\b/i

function collectSignals(
  text: string,
  ciPatterns: Array<{ label: string; regex: RegExp }>,
  csPatterns: Array<{ label: string; regex: RegExp }>,
): string[] {
  const found = new Set<string>()
  for (const p of ciPatterns) {
    if (p.regex.test(text)) {
      found.add(p.label)
    }
  }
  for (const p of csPatterns) {
    if (p.regex.test(text)) {
      found.add(p.label)
    }
  }
  return Array.from(found)
}

/**
 * Validates whether a raw RSS source story is geographically relevant to Australia
 * BEFORE sending it to Claude for full article generation.
 */
export function validateSourceStoryGeography(story: RawRssStory): GeoValidationResult {
  const title = story.title || ''
  const snippet = story.contentSnippet || ''
  const combinedText = `${title}\n${snippet}`

  const auSignals = collectSignals(combinedText, AU_CI_PATTERNS, AU_CS_PATTERNS)
  const intlSignals = collectSignals(combinedText, INTL_CI_PATTERNS, INTL_CS_PATTERNS)

  // Reserve Bank of Australia official releases are inherently Australian monetary/property policy
  const isOfficialRbaSource =
    /reserve bank of australia/i.test(story.sourceName || '') ||
    /rba\.gov\.au/i.test(story.link || '') ||
    /rba\.gov\.au/i.test(story.feedUrl || '')

  if (isOfficialRbaSource && !auSignals.includes('Reserve Bank of Australia')) {
    auSignals.push('Reserve Bank of Australia (Official Source)')
  }

  // Case 1: Purely international story with zero Australian signals
  if (intlSignals.length > 0 && auSignals.length === 0) {
    return {
      isEligible: false,
      primaryLocation: 'International',
      auSignals,
      intlSignals,
      reason: `International story without Australian relevance (detected: ${intlSignals.join(', ')})`,
    }
  }

  // Case 2: Both international and Australian signals detected -> distinguish AU stories mentioning intl terms vs intl stories
  if (intlSignals.length > 0 && auSignals.length > 0) {
    const titleHasAu = collectSignals(title, AU_CI_PATTERNS, AU_CS_PATTERNS).length > 0
    const titleHasIntl = collectSignals(title, INTL_CI_PATTERNS, INTL_CS_PATTERNS).length > 0
    const hasExplicitAuImpact = AU_IMPACT_CONNECTORS.test(combinedText)

    // If headline is foreign without AU signals and no explicit AU impact in snippet, reject
    if (titleHasIntl && !titleHasAu && !hasExplicitAuImpact) {
      return {
        isEligible: false,
        primaryLocation: 'International',
        auSignals,
        intlSignals,
        reason: `Predominantly international headline (${intlSignals.join(', ')}) with no clear, direct Australian property market impact.`,
      }
    }

    // If US HOA is detected alongside only generic 'Strata/Body Corporate' (no AU city/state/country), reject as US story
    const hasOnlyGenericStrata =
      auSignals.length === 1 && auSignals[0] === 'Strata/Body Corporate'
    if (hasOnlyGenericStrata && intlSignals.includes('HOA')) {
      return {
        isEligible: false,
        primaryLocation: 'International',
        auSignals,
        intlSignals,
        reason: `US HOA story (${intlSignals.join(', ')}) without Australian geographical relevance.`,
      }
    }

    // Genuine Australian story whose headline is neutral/local and snippet mentions an international word/city/brand
    if (!titleHasIntl && (titleHasAu || auSignals.length >= 1)) {
      return {
        isEligible: true,
        primaryLocation: 'Australia',
        auSignals,
        intlSignals,
        reason: `Australian story (${auSignals.join(', ')}) with incidental international reference (${intlSignals.join(', ')}).`,
      }
    }

    if (hasExplicitAuImpact || titleHasAu) {
      return {
        isEligible: true,
        primaryLocation: 'International (AU Impact)',
        auSignals,
        intlSignals,
        reason: `International context (${intlSignals.join(', ')}) with direct Australian relevance (${auSignals.join(', ')}).`,
      }
    }

    return {
      isEligible: false,
      primaryLocation: 'International',
      auSignals,
      intlSignals,
      reason: `Mixed international (${intlSignals.join(', ')}) and Australian (${auSignals.join(', ')}) mentions, but no clear direct Australian property impact established.`,
    }
  }

  // Case 3: Clear Australian signals and no international signals
  if (auSignals.length > 0) {
    return {
      isEligible: true,
      primaryLocation: 'Australia',
      auSignals,
      intlSignals,
      reason: `Australian story verified (signals: ${auSignals.join(', ')}).`,
    }
  }

  // Case 4: Unclear geographical relevance (neither Australian nor international signals found)
  return {
    isEligible: false,
    primaryLocation: 'Unclear',
    auSignals: [],
    intlSignals: [],
    reason: 'Geographical relevance to Australia could not be established from headline or content snippet.',
  }
}

/**
 * Final relevance check on the Claude-generated article BEFORE saving to Payload CMS Review Queue.
 * Ensures the generated draft is genuinely focused on Australia and did not slip through as
 * an international story or fabricated localisation.
 */
export function validateGeneratedArticleGeography(article: {
  headline: string
  summary: string
  seoDescription: string
  sections: ArticleSectionContent[]
}): GeoValidationResult {
  const safeSections = Array.isArray(article.sections) ? article.sections : []
  const bodyText = safeSections
    .filter((s) => s && typeof s === 'object')
    .map((s) => {
      const paras = Array.isArray(s.paragraphs) ? s.paragraphs : []
      return `${s.heading || ''} ${paras.join(' ')}`
    })
    .join(' ')
  const combinedText = `${article.headline}\n${article.summary}\n${article.seoDescription}\n${bodyText}`

  const auSignals = collectSignals(combinedText, AU_CI_PATTERNS, AU_CS_PATTERNS)
  const intlSignals = collectSignals(combinedText, INTL_CI_PATTERNS, INTL_CS_PATTERNS)

  // Must have clear Australian relevance in generated content
  if (auSignals.length === 0) {
    return {
      isEligible: false,
      primaryLocation: intlSignals.length > 0 ? 'International' : 'Unclear',
      auSignals,
      intlSignals,
      reason:
        intlSignals.length > 0
          ? `Generated article references international markets (${intlSignals.join(', ')}) without Australian relevance.`
          : 'Generated article lacks clear Australian geographical relevance.',
    }
  }

  // Reject if headline is purely foreign without Australian context
  const headlineAu = collectSignals(article.headline, AU_CI_PATTERNS, AU_CS_PATTERNS)
  const headlineIntl = collectSignals(article.headline, INTL_CI_PATTERNS, INTL_CS_PATTERNS)
  if (headlineIntl.length > 0 && headlineAu.length === 0 && !AU_IMPACT_CONNECTORS.test(combinedText)) {
    return {
      isEligible: false,
      primaryLocation: 'International',
      auSignals,
      intlSignals,
      reason: `Generated headline focuses on international location (${headlineIntl.join(', ')}) without clear Australian property impact.`,
    }
  }

  // Reject if foreign currency symbols (£ / € / US$) appear in generated text
  if (/(?:£|€|\bUSD\b|\bGBP\b)/i.test(combinedText) && !AU_IMPACT_CONNECTORS.test(combinedText)) {
    return {
      isEligible: false,
      primaryLocation: 'International',
      auSignals,
      intlSignals,
      reason: 'Generated article contains non-Australian currency without clear Australian property impact.',
    }
  }

  return {
    isEligible: true,
    primaryLocation: intlSignals.length > 0 ? 'International (AU Impact)' : 'Australia',
    auSignals,
    intlSignals,
    reason: `Final Australian relevance verified (signals: ${auSignals.join(', ')}).`,
  }
}
