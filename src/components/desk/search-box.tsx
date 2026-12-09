import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

/** GET form — works without JS, keeps the query in the URL. */
export function SearchBox({
  action,
  defaultValue,
  placeholder,
  className,
  hidden,
  name = "q",
}: {
  action: string;
  defaultValue?: string;
  placeholder: string;
  className?: string;
  hidden?: Record<string, string | undefined>;
  name?: string;
}) {
  return (
    <form action={action} className={cn("relative", className)} role="search">
      {Object.entries(hidden ?? {}).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-subtle" />
      <input
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="h-11 w-full rounded-full border border-line bg-surface pr-4 pl-11 text-[14px] outline-none transition-[border-color,box-shadow] placeholder:text-subtle focus:border-ink/50 focus:ring-4 focus:ring-ink/[0.05]"
      />
    </form>
  );
}
