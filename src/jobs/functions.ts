import { generateImage } from "./generate-image";
import { generateVideo } from "./generate-video";
import { publishPost } from "./publish-post";
import { checkPostStatus } from "./check-post-status";
import { onboardingRun, regenerateBible } from "./onboarding-run";
import { onboardingScan } from "./onboarding-scan";
import { websiteAnalyst } from "@/agents/website-analyst";
import { visualIdentityAnalyst } from "@/agents/visual-identity";
import { socialMarketAnalyst } from "@/agents/social-market";
import { brandStrategist } from "@/agents/brand-strategist";
import { planner } from "@/agents/planner";
import { produceItem } from "@/agents/weekly/produce-item";
import { autoApprove, onItemSettled, weeklyPlanCheck, weeklyPlanCron } from "@/agents/weekly/plan-flow";
import { publishItem, publishPlan } from "@/agents/publisher";
import { metricsCron, metricsSync } from "@/agents/performance-analyst/sync";
import { learningsCron, weeklyLearnings } from "@/agents/performance-analyst/learn";
import { monthlyRefresh, monthlyRefreshCron } from "./monthly-refresh";
import { monthlyFees, monthlyFeesCron } from "./monthly-fees";
import { applyPause } from "./apply-pause";
import { watchFootage } from "./watch-footage";
import { suggestSubjectsJob } from "./suggest-subjects";

export const functions = [
  // Manual create and publish
  generateImage,
  generateVideo,
  publishPost,
  checkPostStatus,
  // Brand research (agents 1–4)
  onboardingScan,
  onboardingRun,
  regenerateBible,
  websiteAnalyst,
  visualIdentityAnalyst,
  watchFootage,
  suggestSubjectsJob,
  socialMarketAnalyst,
  brandStrategist,
  // Weekly loop (agents 5–9)
  weeklyPlanCron,
  weeklyPlanCheck,
  planner,
  produceItem,
  onItemSettled,
  autoApprove,
  publishPlan,
  publishItem,
  // Learning loop (agent 10)
  metricsCron,
  metricsSync,
  learningsCron,
  weeklyLearnings,
  // Housekeeping
  monthlyRefreshCron,
  monthlyRefresh,
  monthlyFeesCron,
  monthlyFees,
  applyPause,
];
