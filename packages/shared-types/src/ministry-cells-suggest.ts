import { z } from 'zod';
import { ukPostcodeSchema } from './validation';

export const CellBranchSuggestionReasonSchema = z.enum([
  'exact_branch_postcode',
  'province_coverage',
  'nearest_geography',
]);
export type CellBranchSuggestionReason = z.infer<typeof CellBranchSuggestionReasonSchema>;

export const CellBranchSuggestionDtoSchema = z.object({
  branchId: z.string().uuid(),
  branchName: z.string(),
  provinceName: z.string().nullable(),
  location: z.string().nullable(),
  branchPostcode: z.string().nullable(),
  reason: CellBranchSuggestionReasonSchema,
  /** Great-circle distance in kilometres when geocoded; omitted for exact match. */
  distanceKm: z.number().nullable().optional(),
});
export type CellBranchSuggestionDto = z.infer<typeof CellBranchSuggestionDtoSchema>;

export const CellOrgZoneSuggestionDtoSchema = z.object({
  orgUnitId: z.string().uuid(),
  orgUnitName: z.string(),
  levelKey: z.enum(['district', 'zone']),
  referencePostcode: z.string().nullable(),
  reason: z.enum(['exact_reference_postcode', 'nearest_reference_geography']),
  distanceKm: z.number().nullable().optional(),
});
export type CellOrgZoneSuggestionDto = z.infer<typeof CellOrgZoneSuggestionDtoSchema>;

export const CellBranchSuggestionsResponseSchema = z.object({
  memberPostcode: z.string(),
  suggestions: z.array(CellBranchSuggestionDtoSchema),
  zoneSuggestions: z.array(CellOrgZoneSuggestionDtoSchema).optional(),
  suggestedZoneOrgUnitId: z.string().uuid().nullable().optional(),
});
export type CellBranchSuggestionsResponse = z.infer<typeof CellBranchSuggestionsResponseSchema>;

export const CellBranchSuggestQuerySchema = z.object({
  postcode: z.preprocess((v) => (v == null ? '' : String(v)), ukPostcodeSchema),
});
export type CellBranchSuggestQuery = z.infer<typeof CellBranchSuggestQuerySchema>;