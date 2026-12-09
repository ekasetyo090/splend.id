import type { InvitationData } from "@/core/schemas/invitation";

export interface TemplateRenderProps {
  data: InvitationData;
  guestName?: string;
  isPreview?: boolean;
  slug: string;
}
