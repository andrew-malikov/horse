export type MRPreview = {
  title: string;
  files?: string;
  lines?: { added: number; removed: number };
  pipeline?: string;
  approvals?: number;
};
