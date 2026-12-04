import { Activity, CalendarDays, Images, LayoutGrid, LineChart, Send, Settings, Sparkles, type LucideIcon } from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Sidebar sections, top to bottom, in the order a client works: the week's work, the brand, then results.
 * Credits, Notifications and Settings sit at the bottom on their own (NavContent's BottomLinks).
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Work",
    items: [
      { label: "This week", href: "/week", icon: LayoutGrid },
      { label: "Calendar", href: "/calendar", icon: CalendarDays },
      { label: "Posts", href: "/posts", icon: Send },
      { label: "Media", href: "/media", icon: Images },
    ],
  },
  {
    label: "Brand",
    items: [{ label: "Brand", href: "/brand", icon: Sparkles }],
  },
  {
    label: "Insights",
    items: [
      { label: "Performance", href: "/performance", icon: LineChart },
      { label: "Activity", href: "/activity", icon: Activity },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { label: "Settings", href: "/settings", icon: Settings };

export const NAV_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];
