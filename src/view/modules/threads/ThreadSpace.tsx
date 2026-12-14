import { FolderPlus, FolderInput } from "lucide-react";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import type { Place } from "@domain/thread";

export function SpaceChoices({
  current,
  onChoose,
}: {
  current?: string;
  onChoose: (id: string) => void;
}) {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  return spaces.map(({ id, name }) => (
    <DropdownMenuItem key={id} disabled={id === current} onSelect={() => onChoose(id)}>
      {name}
      {hidden.includes(id) && " (hidden)"}
    </DropdownMenuItem>
  ));
}

export function ThreadSpace({ threadId, place }: { threadId: string; place?: Place }) {
  const { send } = AppActor.useActorRef();
  const label = place ? "Move to space" : "Add to space";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label}>
          {place ? <FolderInput /> : <FolderPlus />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{place ? label : "Follow thread and add to space"}</DropdownMenuLabel>
        <SpaceChoices
          current={place?.space}
          onChoose={(space) =>
            send({
              type: "place",
              threadId,
              follow: !place,
              place: { space, settled: place?.settled ?? false },
            })
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
