import type { ReactNode, Ref } from "react";

import type {
  DockActionDescriptor,
  DockBadgeState,
  DockEventHandler,
  DockItem,
} from "./dock";
import type { DockHudDescriptor } from "./hud";
import type { DockIconOverlayConfig } from "./media";
import type {
  DockVisualStyle,
  DockVisualStyleInput,
  DockVisualStyleSection,
} from "./theme";

export interface DockDescriptionProps {
  text?: string | number | null;
  style?: DockVisualStyleSection;
  maxLines?: number;
  animated?: boolean;
}

export interface DockTitleProps {
  text?: string | number | null;
  style?: DockVisualStyleSection;
  animated?: boolean;
}

export interface DockCardHeaderProps {
  item?: DockItem;
  link?: DockItem;
  activeItem?: DockItem | null;
  itemStyle: DockVisualStyle;
  badge?: DockBadgeState;
  showVideoIcon?: boolean;
  isPlaying?: boolean;
  effectiveIconOverlay?: DockIconOverlayConfig | null;
  isIconInteractive?: boolean;
  handleIconClick?: DockEventHandler;
  description?: string | null;
  isTop?: boolean;
  contextCommands?: DockActionDescriptor[];
  isSkeleton?: boolean;
}

export interface DockCardItemProps {
  ref?: Ref<HTMLDivElement>;
  activeItem?: DockItem | null;
  onContentHeightChange?: ((height: number) => void) | null;
  isStackHovered?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  expanded?: boolean;
  hasExtensions?: boolean;
  position: number;
  onClick?: DockEventHandler;
  isTop?: boolean;
  item?: DockItem;
  link?: DockItem;
  isActive?: boolean;
  statusStyle?: DockVisualStyleInput | null;
  isStatusActive?: boolean;
  isHudActive?: boolean;
  isSurfaceActive?: boolean;
  hud?: DockHudDescriptor | null;
  clearHud?: ((id?: string) => void) | null;
  contextCommands?: DockActionDescriptor[];
  compact?: DockCompactProps | null;
  /** Where the trip under way leads; else the page that is open. */
  routePathname?: string;
}

export interface StandardItemContentProps {
  item?: DockItem;
  link?: DockItem;
  activeItem?: DockItem | null;
  isTop?: boolean;
  itemStyle: DockVisualStyle;
  badge?: DockBadgeState;
  isActive?: boolean;
  footerNode?: ReactNode;
  isActionDismissed?: boolean;
  isHudActive?: boolean;
  hud?: DockHudDescriptor | null;
  clearHud?: ((id?: string) => void) | null;
  contextCommands?: DockActionDescriptor[];
  pathname: string;
}

export interface DockCompactProps {
  action?: ReactNode;
  activeItem: DockItem | null;
  contextCommands: DockActionDescriptor[];
  onWidthChange: (width: number) => void;
  setCompact: (compact: boolean) => void;
}
