export type MRPreview = {
  title: string;
  state?: string;
  approvedByMe?: boolean;
  approvalSha?: string;
  files?: string;
  lines?: { added: number; removed: number };
  pipeline?: string;
  approvals?: number;
};

export type MRApproval = { href: string; sha: string; approved: boolean };

export function changeSigns({ added, removed }: NonNullable<MRPreview["lines"]>) {
  const total = added + removed;
  if (!total) return;
  const size = total >= 500 ? 3 : total >= 100 ? 2 : 1;
  const plus = Math.round((size * added) / total);
  return { plus: "+".repeat(plus), minus: "−".repeat(size - plus) };
}
