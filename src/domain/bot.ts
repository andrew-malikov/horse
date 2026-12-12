import type {
  DialogSubmission,
  OpenDialogRequest,
  SubmitDialogResponse,
} from "@mattermost/types/integrations";

export type BotDialog = OpenDialogRequest & { channelId: string; post_id?: string };
export type DialogAnswer = {
  request: BotDialog;
  submission: DialogSubmission["submission"];
  cancelled: boolean;
};
export type DialogResult = SubmitDialogResponse;
