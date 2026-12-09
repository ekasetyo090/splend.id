import type { InvitationData } from "@/core/schemas/invitation";

export interface PublicWishItem {
  id: string;
  guestName: string;
  attendance: "hadir" | "tidak_hadir" | "ragu";
  guestCount: number;
  message: string;
  createdAt: string;
}

export interface TemplateRenderProps {
  data: InvitationData;
  guestName?: string;
  isPreview?: boolean;
  isDraft?: boolean;
  slug: string;
  wishes?: PublicWishItem[];
  turnstileSiteKey?: string;
}
