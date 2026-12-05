import type { GuideChapter } from '../guideTypes'
import { gettingStarted } from './gettingStarted'
import { adminSetup } from './adminSetup'
import { adminFeatures } from './adminFeatures'
import { managerGuide } from './managerGuide'
import { teamGuide } from './teamGuide'
import { faq } from './faq'

/** Full manual, in reading order. Filter with chaptersFor() by role. */
export const GUIDE: GuideChapter[] = [gettingStarted, adminSetup, adminFeatures, managerGuide, teamGuide, faq]
