import { Link, usePathname, type Href } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ComponentType, type ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { APP } from "@/config/app";
import { useAccount } from "@/features/auth/useAccount";
import { useSubjectSummaries, type SubjectSummary } from "@/features/subjects/useSubjects";
import { useTheme } from "@/theme/ThemeProvider";
import { DOCK_FROM, icons, motion, spacing } from "@/theme/tokens";
import { cn } from "@/ui/cn";
import { IconButton } from "@/ui/IconButton";
import { ChartColumn, LayoutDashboard, Library, PanelLeft, Search, Settings2, X } from "@/ui/icons";
import { PanelContext } from "@/ui/panelContext";
import { Text } from "@/ui/Text";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

const NAV: { label: string; href: Href; icon: IconType; tab: boolean }[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard, tab: true },
  { label: "Subjects", href: "/subjects", icon: Library, tab: true },
  { label: "Progress", href: "/progress", icon: ChartColumn, tab: true },
  { label: "Search", href: "/search", icon: Search, tab: false },
  { label: "Settings", href: "/settings", icon: Settings2, tab: true },
];
/** Full attention screens: no panel beside them. */
const FOCUSED = ["/review", "/quiz", "/sign-in"];
const MAX_SUBJECTS = 8;

const STORAGE_KEY = "cortexa.sidePanel";
const onWeb = Platform.OS === "web" && typeof localStorage !== "undefined";
const readCollapsed = () => onWeb && localStorage.getItem(STORAGE_KEY) === "collapsed";

/** One line of the panel: a 2px accent bar marks the current page, so the state isn't colour alone. */
function PanelLink({
  href,
  label,
  detail,
  mark,
  active,
  collapsed,
  toTab,
  onNavigate,
}: {
  href: Href;
  label: string;
  detail?: string;
  mark: ReactNode;
  active: boolean;
  collapsed: boolean;
  /** Tabs already sit under the stack: go back to them instead of piling up copies. */
  toTab?: boolean;
  onNavigate?: () => void;
}) {
  // The browser's own tooltip names an icon once its label is hidden.
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!onWeb) return;
    const el = ref.current as unknown as HTMLElement | null;
    if (collapsed) el?.setAttribute("title", label);
    else el?.removeAttribute("title");
  }, [collapsed, label]);
  return (
    <Link href={href} asChild dismissTo={toTab} onPress={onNavigate}>
      <Pressable
        ref={ref}
        role="link"
        aria-current={active ? "page" : undefined}
        className={cn("h-touch flex-row items-center rounded-md transition-colors duration-fast hover:bg-hover active:bg-pressed", collapsed ? "w-12" : "w-full")}
      >
        <View className={cn("absolute bottom-2.5 left-0 top-2.5 w-0.5 bg-accent transition-opacity duration-base", active ? "opacity-100" : "opacity-0")} />
        <View className="w-12 items-center">{mark}</View>
        {/* Fixed width: the label fades in place instead of being squeezed while the
            panel closes. Faded out, it is still the link's name for screen readers. */}
        <View
          className={cn("absolute left-12 w-44 flex-row items-center gap-2 pr-1 transition-opacity duration-base", collapsed ? "opacity-0" : "opacity-100")}
        >
          <Text variant="label" tone={active ? "ink" : "muted"} numberOfLines={1} className={cn("flex-1", active && "font-sans-semibold")}>
            {label}
          </Text>
          {detail ? (
            <Text variant="meta" tone="muted" className="tabular-nums">
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

/** Who is signed in, at the foot of the panel. Opens the account settings. */
function PanelAccount({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const account = useAccount();
  if (!account) return null;
  return (
    <View className="border-t border-hairline px-3 py-2">
      <Link href="/settings" asChild dismissTo onPress={onNavigate}>
        <Pressable
          role="link"
          className={cn("h-row flex-row items-center rounded-md transition-colors duration-fast hover:bg-hover active:bg-pressed", collapsed ? "w-12" : "w-full")}
        >
          <View className="w-12 items-center">
            <View aria-hidden className="h-9 w-9 items-center justify-center rounded-full bg-accent">
              <Text variant="label" tone="on-accent" className="font-sans-semibold">
                {[...account.name][0]!.toUpperCase()}
              </Text>
            </View>
          </View>
          <View className={cn("absolute left-12 w-44 pl-1 transition-opacity duration-base", collapsed ? "opacity-0" : "opacity-100")}>
            <Text variant="label" numberOfLines={1} className="font-sans-semibold">
              {account.name}
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {account.email ?? "Signed in"}
            </Text>
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

function PanelBody({ collapsed, subjects, toggle, onNavigate }: { collapsed: boolean; subjects: SubjectSummary[]; toggle: ReactNode; onNavigate?: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const listed = subjects.slice(0, MAX_SUBJECTS);
  const openSubject = listed.find((s) => path.startsWith(`/subject/${s.id}`))?.id;
  const isActive = (href: Href) => path === href || (href === "/subjects" && !openSubject && /^\/(subject|lesson)\//.test(path));

  return (
    <View role="navigation" accessibilityLabel="Main" className="w-panel flex-1 bg-surface" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View className="h-row flex-row items-center px-3">
        {toggle}
        <View aria-hidden={collapsed} className={cn("transition-opacity duration-base", collapsed ? "opacity-0" : "opacity-100")}>
          <Text variant="label" className="font-sans-semibold">
            {APP.name}
          </Text>
        </View>
      </View>
      <ScrollView className="flex-1" contentContainerClassName="px-3 pb-4 pt-2" showsVerticalScrollIndicator={false}>
        <View className="gap-1">
          {NAV.map((n) => {
            const active = isActive(n.href);
            return (
              <PanelLink
                key={n.label}
                href={n.href}
                label={n.label}
                active={active}
                collapsed={collapsed}
                toTab={n.tab}
                onNavigate={onNavigate}
                mark={<n.icon size={icons.md} color={active ? colors.accent : colors.muted} strokeWidth={icons.stroke} />}
              />
            );
          })}
        </View>
        {listed.length ? (
          // `invisible` also takes the links out of the tab order once the fade ends.
          <View className={cn("mt-6 border-t border-hairline pt-4 transition-all duration-base", collapsed ? "invisible opacity-0" : "visible opacity-100")}>
            <Text variant="meta" tone="muted" className="pb-2 pl-3">
              Recent subjects
            </Text>
            <View className="gap-1">
              {listed.map((s) => (
                <PanelLink
                  key={s.id}
                  href={{ pathname: "/subject/[id]", params: { id: s.id } }}
                  label={s.title}
                  detail={s.dueCount ? `${s.dueCount} due` : undefined}
                  active={s.id === openSubject}
                  collapsed={false}
                  onNavigate={onNavigate}
                  mark={<View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color_hex }} />}
                />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
      <PanelAccount collapsed={collapsed} onNavigate={onNavigate} />
    </View>
  );
}

/** The same panel over the page, for phones and tablets. Closes on a link, the dimmed page or Escape. */
function Drawer({ open, onClose, subjects }: { open: boolean; onClose: () => void; subjects: SubjectSummary[] }) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return;
    const t = setTimeout(() => setMounted(false), motion.exit);
    return () => clearTimeout(t);
  }, [open, mounted]);
  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {/* Before the dimmed page: the focus trap starts at the first control it finds. */}
      <View
        role="dialog"
        aria-modal
        aria-label="Side panel"
        className={cn("absolute bottom-0 left-0 top-0 z-10 w-panel border-r border-hairline bg-surface shadow-overlay", open ? "animate-drawer-in" : "animate-drawer-out")}
      >
        <PanelBody collapsed={false} subjects={subjects} onNavigate={onClose} toggle={<IconButton icon={X} label="Close side panel" className="w-12" onPress={onClose} />} />
      </View>
      <Pressable
        accessibilityLabel="Close side panel"
        role="button"
        tabIndex={-1}
        onPress={onClose}
        className={cn("absolute inset-0 bg-scrim/scrim", open ? "animate-fade-in" : "animate-fade-out")}
      />
    </Modal>
  );
}

/**
 * App frame. From 1024px the panel docks and collapses to a 72px rail; below that it is a drawer.
 *
 * The motion is one transform. The panel never changes size: the page lies over it, takes its
 * new position at once, then slides there from where it was. Nothing is laid out per frame, and
 * a second press mid-slide continues from the current spot.
 */
export function PanelShell({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const path = usePathname();
  const subjects = useSubjectSummaries() ?? [];
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawer, setDrawer] = useState(false);
  const page = useRef<ComponentRef<typeof View>>(null);
  const slideFrom = useRef<number | null>(null);

  const wide = width >= DOCK_FROM;
  const docked = enabled && wide && !FOCUSED.includes(path);
  const offset = docked ? (collapsed ? spacing.rail : spacing.panel) : 0;

  const toggle = () => {
    if (onWeb && page.current) {
      const now = getComputedStyle(page.current as unknown as HTMLElement).transform;
      slideFrom.current = offset + (now === "none" ? 0 : new DOMMatrixReadOnly(now).m41);
      localStorage.setItem(STORAGE_KEY, collapsed ? "open" : "collapsed");
    }
    setCollapsed(!collapsed);
  };

  useLayoutEffect(() => {
    const from = slideFrom.current;
    slideFrom.current = null;
    if (from === null || !page.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = page.current as unknown as HTMLElement;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ transform: `translateX(${from - offset}px)` }, { transform: "translateX(0)" }], { duration: motion.panel, easing: motion.easingPanel });
  }, [collapsed, offset]);

  const openDrawer = useCallback(() => setDrawer(true), []);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const value = useMemo(() => ({ docked, openDrawer }), [docked, openDrawer]);

  return (
    <PanelContext.Provider value={value}>
      <View className="flex-1 overflow-hidden bg-paper">
        {docked ? (
          <Pressable
            role="button"
            onPress={() => (page.current as unknown as HTMLElement | null)?.focus()}
            className="cx-skip absolute left-3 top-2 z-50 min-h-touch justify-center rounded-md bg-accent px-4"
          >
            <Text variant="label" tone="on-accent">
              Skip to main content
            </Text>
          </Pressable>
        ) : null}
        {docked ? (
          <View className="absolute bottom-0 left-0 top-0 w-panel">
            <PanelBody
              collapsed={collapsed}
              subjects={subjects}
              toggle={<IconButton icon={PanelLeft} label={collapsed ? "Expand side panel" : "Collapse side panel"} aria-expanded={!collapsed} className="w-12" onPress={toggle} />}
            />
          </View>
        ) : null}
        <View ref={page} role="main" tabIndex={-1} className={cn("flex-1 bg-paper", docked && "border-l border-hairline")} style={{ marginLeft: offset }}>
          {children}
        </View>
      </View>
      {enabled && !wide ? <Drawer open={drawer} onClose={closeDrawer} subjects={subjects} /> : null}
    </PanelContext.Provider>
  );
}
