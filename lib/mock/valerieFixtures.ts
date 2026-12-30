import type { LocaleGranularity, LocaleSentimentRecord } from "../../app/actions/valerieLocaleActions";
import type { SovereignDecreeDossierInput } from "../types/decreeDossier";
import type { ClusterPacketPayload } from "../../app/actions/valeriePacketActions";
import type { RevealGateCommunityResults } from "../../components/valerie/RevealGate";

export interface MockPollFixture {
  id: string;
  question_text: string;
  axis_category: string;
  scope_tier: LocaleGranularity;
  target_locale_code: string;
  detected_locales: string[];
  h3_res7: string;
  material_domain: string;
  material_consequence_score: number;
  related_ecosystem_refs: Record<string, string[]>;
  source_urls: string[];
  created_at: string;
}

export interface MockBallotResponseFixture {
  pollId: string;
  likertScore: number;
  confidenceScore: number;
  archetype: string;
  lockedUntil: string;
  lockOffsetHours: number;
  comment: string;
  isUnlocked: boolean;
}

export interface MockPremiseFlagFixture {
  id: string;
  poll_id: string;
  flag_reason: "LOADED_FRAMING" | "FALSE_DICHOTOMY" | "DISPUTED_PREMISE" | "LOCALE_MISMATCH";
  suggested_axis_comment: string | null;
  country_iso: string;
  admin1_code: string;
  admin2_code: string;
  h3_res7: string;
  locked_until: string;
}

export interface MockTooltipCacheFixture {
  original_text_hash: string;
  original_text: string;
  target_language: "en";
  target_reading_level: "elementary" | "general" | "advanced";
  cached_translation: string;
}

/**
 * Runtime flag guarding all synthetic offline sandbox data.
 * Never enabled in production unless explicitly set to "true".
 */
export function isValerieMockMode(): boolean {
  return process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE === "true";
}

export const MOCK_REFERENCE_TIMESTAMP = "2026-12-30T12:00:00.000Z";

export const MOCK_POLLS: MockPollFixture[] = [
  {
    id: "mock-poll-local-001",
    question_text:
      "Should the city expand [[pedestrian-only zone]] hours along Main Street to prioritize foot safety over curbside parking?",
    axis_category: "REALPOLITIK",
    scope_tier: "LOCAL",
    target_locale_code: "US-OH-FRANKLIN",
    detected_locales: ["US-OH", "US"],
    h3_res7: "872a1072bffffff",
    material_domain: "Transit & Safety",
    material_consequence_score: 0.84,
    related_ecosystem_refs: {
      patchwork: ["PW-INFRA-104"],
      speak_for_the_dead: ["SFTD-DOT-22"],
    },
    source_urls: ["https://valerie-stag.sunshade.icu/sources/main-street-corridor"],
    created_at: "2026-12-28T10:00:00.000Z",
  },
  {
    id: "mock-poll-state-002",
    question_text:
      "Should state utility regulators require municipal grid backups before approving new industrial load permits?",
    axis_category: "ETHICS_LAW",
    scope_tier: "STATE",
    target_locale_code: "US-OH",
    detected_locales: ["US-OH", "US"],
    h3_res7: "872a1072bffffff",
    material_domain: "Utilities & Grid",
    material_consequence_score: 0.88,
    related_ecosystem_refs: {
      patchwork: ["PW-GRID-408"],
    },
    source_urls: ["https://valerie-stag.sunshade.icu/sources/grid-reserve-rule"],
    created_at: "2026-12-28T09:00:00.000Z",
  },
  {
    id: "mock-poll-national-003",
    question_text:
      "Should federal highway grants prioritize repair of existing bridges over widening suburban expressways?",
    axis_category: "PRINCIPLE",
    scope_tier: "NATIONAL",
    target_locale_code: "US",
    detected_locales: ["US"],
    h3_res7: "872a1072bffffff",
    material_domain: "Infrastructure",
    material_consequence_score: 0.79,
    related_ecosystem_refs: {
      patchwork: ["PW-BRIDGE-711"],
    },
    source_urls: ["https://valerie-stag.sunshade.icu/sources/highway-grant-allocation"],
    created_at: "2026-12-27T18:00:00.000Z",
  },
  {
    id: "mock-poll-global-004",
    question_text:
      "Should cross-border [[carbon offset]] registries adopt shared third-party audit rules before issuing trade credits?",
    axis_category: "ETHICS_LAW",
    scope_tier: "GLOBAL",
    target_locale_code: "GLOBAL",
    detected_locales: ["US", "CA", "EU"],
    h3_res7: "87195da49ffffff",
    material_domain: "Environment & Trade",
    material_consequence_score: 0.76,
    related_ecosystem_refs: {
      speak_for_the_dead: ["SFTD-EPA-09"],
    },
    source_urls: ["https://valerie-stag.sunshade.icu/sources/offset-audit-treaty"],
    created_at: "2026-12-27T12:00:00.000Z",
  },
];

export const MOCK_BALLOT_RESPONSES: MockBallotResponseFixture[] = [
  {
    pollId: "mock-poll-local-001",
    likertScore: 2,
    confidenceScore: 85,
    archetype: "Bedrock Conviction",
    lockedUntil: "2026-12-31T06:00:00.000Z",
    lockOffsetHours: 18,
    comment: "Foot traffic safety and emergency access lanes should be tested for one season.",
    isUnlocked: false,
  },
  {
    pollId: "mock-poll-national-003",
    likertScore: 1,
    confidenceScore: 72,
    archetype: "Grounded Support",
    lockedUntil: "2026-12-29T10:00:00.000Z",
    lockOffsetHours: -2,
    comment: "Preventing bridge backlogs reduces long-term repair costs for local taxpayers.",
    isUnlocked: true,
  },
];

export const MOCK_PREMISE_FLAGS: MockPremiseFlagFixture[] = [
  {
    id: "mock-flag-001",
    poll_id: "mock-poll-local-001",
    flag_reason: "FALSE_DICHOTOMY",
    suggested_axis_comment: "Include a third option for timed delivery windows before 10am.",
    country_iso: "US",
    admin1_code: "US-OH",
    admin2_code: "Franklin County",
    h3_res7: "872a1072bffffff",
    locked_until: "2026-12-31T06:00:00.000Z",
  },
  {
    id: "mock-flag-002",
    poll_id: "mock-poll-state-002",
    flag_reason: "DISPUTED_PREMISE",
    suggested_axis_comment: "Grid reserve projections vary by utility balancing zone.",
    country_iso: "US",
    admin1_code: "US-OH",
    admin2_code: "Cuyahoga County",
    h3_res7: "872ab120affffff",
    locked_until: "2026-12-29T08:00:00.000Z",
  },
];

export const MOCK_TOOLTIP_CACHE: MockTooltipCacheFixture[] = [
  {
    original_text_hash: "0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9",
    original_text: "pedestrian-only zone",
    target_language: "en",
    target_reading_level: "elementary",
    cached_translation: "A street where people walk safely and regular cars are not allowed to drive.",
  },
  {
    original_text_hash: "1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a",
    original_text: "pedestrian-only zone",
    target_language: "en",
    target_reading_level: "general",
    cached_translation:
      "An urban area restricted to foot traffic where motor vehicles are prohibited or limited to improve safety and air quality.",
  },
  {
    original_text_hash: "2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b",
    original_text: "carbon offset",
    target_language: "en",
    target_reading_level: "advanced",
    cached_translation:
      "A verified reduction or sequestration of greenhouse gases used to compensate for residual emissions elsewhere under standardized accounting rules.",
  },
];

export const MOCK_LOCALE_ROLLUPS: Record<LocaleGranularity, LocaleSentimentRecord[]> = {
  LOCAL: [
    {
      locale_bucket: "872a1072bffffff",
      participant_count: 42,
      vote_count: 38,
      flag_count: 4,
      mean_likert: 1.35,
      mean_confidence: 81.2,
      weighted_salience: 1.48,
      is_inside_blast_radius: true,
      shockwave_24h_likert: 1.65,
      settled_likert: 1.25,
    },
    {
      locale_bucket: "872a1070effffff",
      participant_count: 28,
      vote_count: 25,
      flag_count: 3,
      mean_likert: 0.45,
      mean_confidence: 64.0,
      weighted_salience: 0.52,
      is_inside_blast_radius: false,
      shockwave_24h_likert: 0.62,
      settled_likert: 0.38,
    },
  ],
  STATE: [
    {
      locale_bucket: "US-OH",
      participant_count: 186,
      vote_count: 171,
      flag_count: 15,
      mean_likert: 1.12,
      mean_confidence: 76.4,
      weighted_salience: 1.24,
      is_inside_blast_radius: true,
      shockwave_24h_likert: 1.38,
      settled_likert: 1.05,
    },
    {
      locale_bucket: "US-PA",
      participant_count: 94,
      vote_count: 89,
      flag_count: 5,
      mean_likert: 0.58,
      mean_confidence: 68.5,
      weighted_salience: 0.64,
      is_inside_blast_radius: false,
      shockwave_24h_likert: 0.72,
      settled_likert: 0.51,
    },
  ],
  NATIONAL: [
    {
      locale_bucket: "US",
      participant_count: 412,
      vote_count: 389,
      flag_count: 23,
      mean_likert: 0.96,
      mean_confidence: 74.1,
      weighted_salience: 1.08,
      is_inside_blast_radius: true,
      shockwave_24h_likert: 1.18,
      settled_likert: 0.91,
    },
  ],
  GLOBAL: [
    {
      locale_bucket: "GLOBAL",
      participant_count: 540,
      vote_count: 508,
      flag_count: 32,
      mean_likert: 0.88,
      mean_confidence: 71.8,
      weighted_salience: 0.94,
      is_inside_blast_radius: false,
      shockwave_24h_likert: 1.02,
      settled_likert: 0.83,
    },
  ],
};

export const MOCK_COMMUNITY_RESULTS: RevealGateCommunityResults = {
  totalVotes: 389,
  meanLikert: 0.96,
  meanConfidence: 74.1,
  weightedSalience: 1.08,
  distribution: [
    { likertScore: -2, voteCount: 24, avgConfidence: 70, pctOfTotal: 6.2 },
    { likertScore: -1, voteCount: 38, avgConfidence: 65, pctOfTotal: 9.8 },
    { likertScore: 0, voteCount: 23, avgConfidence: 55, pctOfTotal: 5.9 },
    { likertScore: 1, voteCount: 152, avgConfidence: 73, pctOfTotal: 39.1 },
    { likertScore: 2, voteCount: 152, avgConfidence: 82, pctOfTotal: 39.1 },
  ],
};

export const MOCK_SOVEREIGN_DECREE: SovereignDecreeDossierInput = {
  decreeId: "mock-decree-001",
  decreeTitle: "Mock Civic Mandate: Prioritize Repair of Existing Public Bridges",
  mandateText:
    "Verified citizens across state and national cohorts recorded a 78.2% calibrated consensus favoring repair-first allocation for existing public bridge infrastructure.",
  merkleRootHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  createdAt: "2026-12-29T18:00:00.000Z",
  deedInfo: {
    parcelId: "UNRECORDED",
    ownerName: "Mock Sandbox Fixture",
    propertyAddress: "District US-OH",
    zoningClassification: "Public Right-of-Way",
    isVerifiedParcelRecord: false,
  },
  mrpMetrics: {
    sampleSize: 412,
    supermajorityScore: 0.782,
    marginOfError: 0.032,
    confidenceInterval: 0.95,
    turnoutWeight: 1.0,
    demographicCoverageScore: 0.89,
  },
  gisProofs: [],
  photos: [],
  verificationUrl: "/decree/mock-decree-001",
};

export function getMockActivePacket(): ClusterPacketPayload {
  const [anchor, ...rest] = MOCK_POLLS;
  return {
    packet_id: "mock-packet-001",
    is_surge: false,
    cluster_id: "mock-cluster-001",
    material_domain: anchor.material_domain,
    material_consequence_score: anchor.material_consequence_score,
    anchor_poll: anchor,
    companion_polls: rest.slice(0, 2),
    total_packet_polls: 3,
    message: "Loaded from local mock sandbox (NEXT_PUBLIC_VALERIE_MOCK_MODE=true).",
  };
}

export function getMockPollById(id: string): MockPollFixture | null {
  return MOCK_POLLS.find((poll) => poll.id === id) ?? null;
}

export function getMockBallotForPoll(
  pollId: string,
  nowMs: number = Date.now()
): MockBallotResponseFixture | null {
  const fixture = MOCK_BALLOT_RESPONSES.find((r) => r.pollId === pollId);
  if (!fixture) return null;
  const lockedUntilMs = nowMs + fixture.lockOffsetHours * 3600_000;
  return {
    ...fixture,
    lockedUntil: new Date(lockedUntilMs).toISOString(),
    isUnlocked: lockedUntilMs <= nowMs,
  };
}

export function getMockDecreeById(
  id: string,
  origin?: string
): SovereignDecreeDossierInput | null {
  if (id !== MOCK_SOVEREIGN_DECREE.decreeId) return null;
  if (!origin) return MOCK_SOVEREIGN_DECREE;
  return {
    ...MOCK_SOVEREIGN_DECREE,
    verificationUrl: `${origin.replace(/\/+$/, "")}/decree/${MOCK_SOVEREIGN_DECREE.decreeId}`,
  };
}
