import { ParentRecapTemplate } from '../../types';

/**
 * Lazy-loads the handcrafted Parent Recap template for a specific class.
 * Returns null only if an unmapped legacy class ID is requested.
 */
export const loadParentRecapTemplate = async (
  classId: string,
  track?: string
): Promise<ParentRecapTemplate | null> => {
  if (!classId) return null;

  if (track === 'niño' || /^c-b[zeac]-\d+$/.test(classId)) {
    const { KIDS_CLASSIC_PARENT_RECAPS } = await import('./kidsClassic');
    if (KIDS_CLASSIC_PARENT_RECAPS[classId]) {
      return KIDS_CLASSIC_PARENT_RECAPS[classId];
    }
  }

  const normalizedId = classId.replace(/^c-(kids|adults)-/, 'c-teens-');

  if (/^c-teens-basic-(zero|[1-3])-/.test(normalizedId)) {
    const { STUDIO_BASIC_PARENT_RECAPS } = await import('./studioBasic');
    return STUDIO_BASIC_PARENT_RECAPS[normalizedId] || null;
  }

  if (/^c-teens-/.test(normalizedId)) {
    const { STUDIO_UPPER_PARENT_RECAPS } = await import('./studioUpper');
    return STUDIO_UPPER_PARENT_RECAPS[normalizedId] || null;
  }

  return null;
};
