// GEO Lens — Score Engine
// Calculate the final weighted GEO Score from all module results.

import { SCORING_WEIGHTS } from '../utils/constants.js';

/**
 * Calculate the final GEO Score.
 * @param {object} results - { crawler, schema, content, eeat, answerFormat }
 * @param {string} pageType - Detected page type
 * @param {string} url - Page URL
 * @returns {object} Score result
 */
export function calculateScore(results, pageType, url) {
  const weights = SCORING_WEIGHTS[pageType] || SCORING_WEIGHTS.default;

  const dimensions = {
    crawlerAccess: {
      score: results.crawler?.score ?? 50,
      weight: weights.crawlerAccess
    },
    schemaReadiness: {
      score: results.schema?.score ?? 50,
      weight: weights.schemaReadiness
    },
    contentExtractability: {
      score: results.content?.overallScore ?? 50,
      weight: weights.contentExtractability
    },
    eeatSignals: {
      score: results.eeat?.overallScore ?? 50,
      weight: weights.eeatSignals
    },
    answerFormat: {
      score: results.answerFormat?.overallScore ?? 50,
      weight: weights.answerFormat
    }
  };

  // Calculate weighted overall
  let overall = 0;
  for (const dim of Object.values(dimensions)) {
    dim.weighted = Math.round(dim.score * dim.weight * 10) / 10;
    overall += dim.weighted;
  }
  overall = Math.round(overall);
  overall = Math.max(0, Math.min(100, overall));

  const grade = getGrade(overall);

  return {
    overall,
    grade,
    dimensions,
    pageType,
    url,
    timestamp: new Date().toISOString()
  };
}

/**
 * Get letter grade and metadata for a score.
 */
export function getGrade(score) {
  if (score >= 90) return { grade: 'A+', label: 'Excellent', color: '#10b981' };
  if (score >= 80) return { grade: 'A',  label: 'Very Good', color: '#22c55e' };
  if (score >= 70) return { grade: 'B',  label: 'Good',      color: '#84cc16' };
  if (score >= 60) return { grade: 'C',  label: 'Needs Work', color: '#eab308' };
  if (score >= 50) return { grade: 'D',  label: 'Poor',      color: '#f97316' };
  return              { grade: 'F',  label: 'Critical',   color: '#ef4444' };
}

/**
 * Get a color for a 0-100 score (CSS color string).
 */
export function getScoreColor(score) {
  if (score >= 90) return '#10b981';
  if (score >= 80) return '#22c55e';
  if (score >= 70) return '#84cc16';
  if (score >= 60) return '#eab308';
  if (score >= 50) return '#f97316';
  return '#ef4444';
}

/**
 * Get a text label for a 0-100 score.
 */
export function getScoreLabel(score) {
  if (score >= 90) return 'Excellent';
  if (score >= 80) return 'Very Good';
  if (score >= 70) return 'Good';
  if (score >= 60) return 'Needs Work';
  if (score >= 50) return 'Poor';
  return 'Critical';
}
