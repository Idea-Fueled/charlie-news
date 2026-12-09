import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  validateSourceStoryGeography,
  validateGeneratedArticleGeography,
} from '@/lib/automation/geoFilter'
import { getVerifiedFeedUrls, getVerifiedRssSources } from '@/config/rssSources'
import { runClaudeAutomation } from '@/lib/automation/orchestrator'
import { parseAutomationRunLogs } from '@/lib/automation/runLogs'
import { buildLexicalBody } from '@/lib/automation/lexical'
import { generateArticleWithClaude } from '@/lib/automation/claude'
import type { RawRssStory } from '@/lib/automation/rss'

function makeStory(overrides: Partial<RawRssStory>): RawRssStory {
  return {
    title: 'Default Title',
    link: 'https://www.realestate.com.au/news/story-1',
    contentSnippet: 'Default snippet.',
    pubDate: '2026-12-09T06:00:00Z',
    guid: 'story-1',
    sourceName: 'Realestate.com.au News',
    ...overrides,
  }
}

describe('Australian Geographical Filtering & RSS Prioritisation', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    global.fetch = originalFetch
    vi.restoreAllMocks()
  })

  describe('RSS Feed Prioritisation', () => {
    it('prioritises au_primary feeds ahead of mixed_au_intl feeds', () => {
      const urls = getVerifiedFeedUrls()
      const sources = getVerifiedRssSources()
      const auPrimaryUrls = new Set(
        sources.filter((s) => s.geoFocus === 'au_primary').map((s) => s.rssUrl),
      )

      let seenMixed = false
      for (const url of urls) {
        if (auPrimaryUrls.has(url)) {
          expect(seenMixed).toBe(false)
        } else {
          seenMixed = true
        }
      }
      expect(urls.length).toBeGreaterThan(0)
    })
  })

  describe('Pre-Generation Source Story Geographical Validation', () => {
    it('1. Accepts Australian property news', () => {
      const story = makeStory({
        title: 'Sydney auction clearance rates climb to 72% as buyer demand strengthens',
        contentSnippet:
          'CoreLogic data shows inner-west Sydney and Melbourne suburbs led weekend auction activity across Australia.',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(true)
      expect(result.primaryLocation).toBe('Australia')
    })

    it('2. Accepts Australian housing and government policy news', () => {
      const story = makeStory({
        title: 'NSW Government expands First Home Guarantee and stamp duty concessions',
        contentSnippet:
          'New South Wales buyers purchasing properties under A$950,000 will benefit from updated state housing policy.',
        sourceName: 'The Guardian Australia',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(true)
      expect(result.primaryLocation).toBe('Australia')
    })

    it('3. Accepts Australian renovation and real estate news', () => {
      const story = makeStory({
        title: 'Melbourne heritage terrace renovation costs rise under NCC updates',
        contentSnippet:
          'Victorian builders report higher material costs for kitchen and bathroom extensions in Fitzroy.',
        sourceName: 'Build.com.au',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(true)
      expect(result.primaryLocation).toBe('Australia')
    })

    it('4. Rejects UK property news', () => {
      const story = makeStory({
        title: 'London house prices dip 1.4% as Bank of England holds base rate',
        contentSnippet:
          'Rightmove data shows UK buyers in Manchester and London facing £2,100 monthly mortgage repayments under stamp duty land tax rules.',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(false)
      expect(result.primaryLocation).toBe('International')
    })

    it('5. Rejects US property news', () => {
      const story = makeStory({
        title: 'New York luxury penthouse sells for US$42 million in Manhattan',
        contentSnippet:
          'Zillow and Redfin report US mortgage rates remain elevated across California and Florida.',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(false)
      expect(result.primaryLocation).toBe('International')
    })

    it('6. Rejects international news without Australian relevance', () => {
      const story = makeStory({
        title: 'Toronto condo sales slump 18% amid stricter Canadian foreign buyer rules',
        contentSnippet:
          'Ontario housing starts slowed in Q3 as Vancouver and Montreal developers delayed high-rise launches.',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(false)
      expect(result.primaryLocation).toBe('International')
    })

    it('7. Accepts international news with a direct impact on Australian property', () => {
      const story = makeStory({
        title: 'US Federal Reserve rate cut: what it means for the RBA and Australian mortgages',
        contentSnippet:
          'Economists say the Federal Reserve move could influence RBA cash rate expectations and Australian housing affordability.',
        sourceName: 'ABC News Business',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(true)
      expect(result.primaryLocation).toBe('International (AU Impact)')
    })

    it('8. Skips stories with unclear geographical relevance', () => {
      const story = makeStory({
        title: '5 minimalist kitchen lighting ideas for modern homes',
        contentSnippet:
          'Pendant lights and warm LED strips can transform any open-plan living space on a modest budget.',
        sourceName: 'Homes to Love',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(false)
      expect(result.primaryLocation).toBe('Unclear')
    })

    it('Does not falsely trigger on lowercase "us" pronoun in Australian story', () => {
      const story = makeStory({
        title: 'Brisbane builders tell us why timber supply is stabilising in Queensland',
        contentSnippet:
          'Local contractors in QLD shared insights with us on renovation timelines.',
      })
      const result = validateSourceStoryGeography(story)
      expect(result.isEligible).toBe(true)
      expect(result.primaryLocation).toBe('Australia')
    })

    it('Accepts genuine Australian stories mentioning international styles, buyers, or companies', () => {
      const wongaPark = makeStory({
        title: 'American-inspired Wonga Park estate offered for the first time',
        contentSnippet: 'Luxury acreage in Melbourne, Victoria with resort-style pool.',
      })
      expect(validateSourceStoryGeography(wongaPark).isEligible).toBe(true)

      const investaDeal = makeStory({
        title: 'Canadian giant backs $500m fund for studio apartments with Investa',
        contentSnippet: 'Australian property group Investa partners on residential build-to-rent.',
      })
      expect(validateSourceStoryGeography(investaDeal).isEligible).toBe(true)
    })

    it('Rejects US HOA stories even if RSS snippet mentions strata', () => {
      const usHoa = makeStory({
        title: 'Neighbours fight to get $250k lost in strata fail',
        contentSnippet:
          'Homeowners in Florida face steep HOA fees in a US condominium dispute.',
      })
      const res = validateSourceStoryGeography(usHoa)
      expect(res.isEligible).toBe(false)
      expect(res.primaryLocation).toBe('International')
    })
  })

  describe('Post-Generation Article Geographical Validation', () => {
    it('Rejects generated draft with UK/US focus or foreign currency without AU impact', () => {
      const result = validateGeneratedArticleGeography({
        headline: 'London Flat Prices Surge After Bank of England Update',
        summary: 'UK buyers face higher £350,000 entry prices across Greater London.',
        seoDescription: 'London housing market update for UK buyers.',
        sections: [
          {
            heading: 'UK Market Update',
            paragraphs: [
              'Property prices across London and Manchester rose by 3% this quarter.',
            ],
          },
        ],
      })
      expect(result.isEligible).toBe(false)
    })

    it('Accepts generated draft focused on Australian property', () => {
      const result = validateGeneratedArticleGeography({
        headline: 'RBA Holds Cash Rate Steady as Sydney and Melbourne Prices Stabilise',
        summary:
          'The Reserve Bank of Australia kept the official cash rate on hold, offering relief to Australian mortgage holders.',
        seoDescription: 'RBA cash rate decision and Australian property market impact.',
        sections: [
          {
            heading: 'RBA Decision Overview',
            paragraphs: [
              'Homeowners across New South Wales, Victoria, and Queensland are assessing borrowing capacity.',
            ],
          },
        ],
      })
      expect(result.isEligible).toBe(true)
    })
  })

  describe('Orchestrator End-to-End Geo-Filtering & Insufficient Stories Handling', () => {
    it('Filters out UK/US/unclear stories, generates only 1 Australian draft when insufficient AU stories exist, and logs rejections', async () => {
      const mixedRss = `
        <rss version="2.0">
          <channel>
            <title>Mixed Property Wire</title>
            <item>
              <title>London Housing Market Sees £50,000 Price Drop in Kensington</title>
              <link>https://www.realestate.com.au/news/uk-kensington-drop</link>
              <description>UK estate agents report slower demand in London under Bank of England rates.</description>
              <pubDate>Wed, 09 Dec 2026 06:00:00 +1100</pubDate>
            </item>
            <item>
              <title>5 Paint Colours That Make Small Rooms Feel Larger</title>
              <link>https://www.realestate.com.au/lifestyle/paint-colours</link>
              <description>Interior stylists share tips on neutral tones and natural light.</description>
              <pubDate>Wed, 09 Dec 2026 06:10:00 +1100</pubDate>
            </item>
            <item>
              <title>Melbourne Inner-North Terrace Renovations See Strong Demand in 2026</title>
              <link>https://www.realestate.com.au/news/melbourne-terrace-reno-2026</link>
              <description>Victorian homeowners in Fitzroy and Carlton are investing in energy-efficient extensions across Australia.</description>
              <pubDate>Wed, 09 Dec 2026 06:20:00 +1100</pubDate>
            </item>
            <item>
              <title>Miami Waterfront Condos Hit Record US$15 Million Valuations</title>
              <link>https://www.realestate.com.au/news/miami-condos-us</link>
              <description>Florida real estate attracts US buyers amid Federal Reserve rate shifts.</description>
              <pubDate>Wed, 09 Dec 2026 06:30:00 +1100</pubDate>
            </item>
          </channel>
        </rss>
      `

      const createdArticles: any[] = []
      let runUpdateData: any = null

      const mockPayload: any = {
        find: vi.fn(async ({ collection, where }: any) => {
          if (collection === 'automation-runs') {
            return { docs: [], totalDocs: 0 }
          }
          if (collection === 'sections') {
            return {
              docs: [
                { id: 1, name: 'Design & Renovation', slug: 'design-renovation' },
                { id: 2, name: 'Policy', slug: 'policy' },
              ],
              totalDocs: 2,
            }
          }
          if (collection === 'articles') {
            return { docs: [], totalDocs: 0 }
          }
          return { docs: [], totalDocs: 0 }
        }),
        create: vi.fn(async ({ collection, data }: any) => {
          if (collection === 'automation-runs') {
            return { id: 999, ...data }
          }
          if (collection === 'articles') {
            const doc = { id: 100 + createdArticles.length, ...data }
            createdArticles.push(doc)
            return doc
          }
          return { id: 1, ...data }
        }),
        update: vi.fn(async ({ collection, data }: any) => {
          if (collection === 'automation-runs') {
            runUpdateData = data
          }
          return { id: 999, ...data }
        }),
      }

      const report = await runClaudeAutomation(mockPayload, {
        force: true,
        useMock: true,
        rssFeeds: ['data:application/rss+xml,' + encodeURIComponent(mixedRss)],
      })

      expect(report.success).toBe(true)
      expect(report.result).toBe('Success')
      expect(report.storiesChecked).toBe(4)
      expect(report.draftsCreated).toBe(1) // Only 1 AU story eligible -> generates 1 instead of 2!
      expect(createdArticles).toHaveLength(1)
      expect(createdArticles[0].status).toBe('Draft')
      expect(createdArticles[0].headline).toContain('Melbourne')

      // Verify skipped stories & reasons are saved in dedicated filteringLogs/storiesFiltered fields (and NOT in errors)
      expect(report.skippedStories).toHaveLength(3)
      expect(runUpdateData?.storiesFiltered).toBe(3)
      expect(runUpdateData?.errors).toBeNull()
      expect(runUpdateData?.filteringLogs).toContain('London Housing Market')
      expect(runUpdateData?.filteringLogs).toContain('5 Paint Colours')
      expect(runUpdateData?.filteringLogs).toContain('Miami Waterfront Condos')
    })
  })

  describe('Automation Run Log Parser (Dashboard Backwards Compatibility)', () => {
    it('separates legacy geo-filter logs, RSS warnings, and actual errors from errors field', () => {
      const legacyRun = {
        errors:
          'RSS source failure: Empty feed response from https://build.com.au/feed\n[Geo Filter] Skipped "London Flat" (UK): International\n[Geo Filter] Skipped "Paint Tips" (Design): Unclear\nDatabase save error for "Test": Timeout',
      }
      const parsed = parseAutomationRunLogs(legacyRun)
      expect(parsed.filteredCount).toBe(2)
      expect(parsed.filteringLogs).toHaveLength(2)
      expect(parsed.warnings).toEqual([
        'RSS source failure: Empty feed response from https://build.com.au/feed',
      ])
      expect(parsed.errors).toEqual(['Database save error for "Test": Timeout'])
    })

    it('reads dedicated storiesFiltered and filteringLogs fields for new runs', () => {
      const newRun = {
        storiesFiltered: 63,
        filteringLogs:
          '[Geo Filter] Skipped "Story A" (Source): Reason A\n[Geo Filter] Skipped "Story B" (Source): Reason B',
        errors: 'RSS source failure: Empty feed response from https://build.com.au/feed',
      }
      const parsed = parseAutomationRunLogs(newRun)
      expect(parsed.filteredCount).toBe(63)
      expect(parsed.filteringLogs).toHaveLength(2)
      expect(parsed.warnings).toHaveLength(1)
      expect(parsed.errors).toHaveLength(0)
    })
  })

  describe('Regression Tests: Malformed AI Responses, Undefined .map(), & Per-Story Isolation', () => {
    it('buildLexicalBody safely handles malformed table rows without throwing undefined .map()', () => {
      const lexical = buildLexicalBody([
        {
          heading: 'Market Comparison',
          paragraphs: ['Summary paragraph in Melbourne.'],
          table: {
            rows: [
              { cells: ['Metric', 'Value'], isHeader: true },
              { cells: undefined as any }, // previously caused "Cannot read properties of undefined (reading 'map')"
              ['Median', '$950,000'] as any,
            ],
          },
        },
      ])
      expect(lexical.root.children.length).toBeGreaterThanOrEqual(2)
    })

    it('generateArticleWithClaude rejects missing/non-array sections or paragraphs instead of crashing', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          content: [
            {
              text: JSON.stringify({
                headline: 'Sydney Market Update',
                summary: 'Short summary',
                seoDescription: 'Short SEO',
                sectionSlug: 'market',
                // sections intentionally missing
              }),
            },
          ],
          usage: { input_tokens: 100, output_tokens: 50 },
        }),
      })
      global.fetch = fetchMock

      const story = makeStory({
        title: 'Sydney market update',
        contentSnippet: 'Sydney auction results across NSW.',
      })

      const res = await generateArticleWithClaude(
        story,
        [{ id: 3, name: 'Market', slug: 'market' }],
        { apiKey: 'test-key', useMock: false },
      )
      expect(res.success).toBe(false)
      expect(res.error).toContain('missing or empty sections array')
    })

    it('orchestrator isolates individual story failures and continues processing next eligible story', async () => {
      const twoAuStoriesRss = `
        <rss version="2.0">
          <channel>
            <title>Australian Property Wire</title>
            <item>
              <title>Sydney First Story That Throws During Processing</title>
              <link>https://www.realestate.com.au/news/sydney-first-fail</link>
              <description>Sydney NSW housing update.</description>
              <pubDate>Wed, 09 Dec 2026 06:00:00 +1100</pubDate>
            </item>
            <item>
              <title>Melbourne Second Story That Succeeds Cleanly</title>
              <link>https://www.realestate.com.au/news/melbourne-second-pass</link>
              <description>Melbourne Victoria housing update.</description>
              <pubDate>Wed, 09 Dec 2026 06:15:00 +1100</pubDate>
            </item>
          </channel>
        </rss>
      `

      const createdArticles: any[] = []
      let runUpdateData: any = null
      let createCalls = 0

      const mockPayload: any = {
        find: vi.fn(async ({ collection }: any) => {
          if (collection === 'automation-runs') return { docs: [], totalDocs: 0 }
          if (collection === 'sections') {
            return {
              docs: [{ id: 1, name: 'Design & Renovation', slug: 'design-renovation' }],
              totalDocs: 1,
            }
          }
          if (collection === 'articles') return { docs: [], totalDocs: 0 }
          return { docs: [], totalDocs: 0 }
        }),
        create: vi.fn(async ({ collection, data }: any) => {
          if (collection === 'automation-runs') return { id: 888, ...data }
          if (collection === 'articles') {
            createCalls += 1
            if (createCalls === 1) {
              throw new Error('Simulated per-story failure on first candidate')
            }
            const doc = { id: 200 + createdArticles.length, ...data }
            createdArticles.push(doc)
            return doc
          }
          return { id: 1, ...data }
        }),
        update: vi.fn(async ({ collection, data }: any) => {
          if (collection === 'automation-runs') runUpdateData = data
          return { id: 888, ...data }
        }),
      }

      const report = await runClaudeAutomation(mockPayload, {
        force: true,
        useMock: true,
        rssFeeds: ['data:application/rss+xml,' + encodeURIComponent(twoAuStoriesRss)],
      })

      expect(report.result).toBe('Partial')
      expect(report.draftsCreated).toBe(1)
      expect(createdArticles).toHaveLength(1)
      expect(createdArticles[0].headline).toContain('Melbourne')
      expect(runUpdateData?.errors).toContain('Simulated per-story failure')
    })
  })
})
