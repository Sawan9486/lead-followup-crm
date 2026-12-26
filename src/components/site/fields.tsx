import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const BOX =
  "mt-1.5 block w-full rounded-md border-[1.5px] bg-white px-3 text-base leading-snug text-ink";

export interface FieldProps {
  name: string;
  label: string;
  value?: string;
  error?: string;
  className?: string;
}

function Wrap({
  name,
  label,
  error,
  className,
  children,
  note,
}: FieldProps & { children: ReactNode; note?: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="text-red mt-1 font-semibold">
          {error}
        </p>
      ) : (
        note
      )}
    </div>
  );
}

const about = ({ name, error }: FieldProps) => ({
  id: name,
  name,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${name}-error` : undefined,
});
const edge = (error?: string) => (error ? "border-red" : "border-field");

export function TextField({
  type = "text",
  note,
  hint,
  autoComplete,
  inputMode,
  onChange,
  maxLength,
  ...field
}: FieldProps & {
  type?: string;
  note?: ReactNode;
  /** Stays under the field, also next to an error. */
  hint?: string;
  autoComplete?: string;
  inputMode?: "numeric" | "tel" | "email";
  onChange?: (value: string) => void;
  maxLength?: number;
}) {
  return (
    <Wrap {...field} note={note}>
      <input
        {...about(field)}
        aria-describedby={
          [field.error && `${field.name}-error`, hint && `${field.name}-hint`]
            .filter(Boolean)
            .join(" ") || undefined
        }
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        maxLength={maxLength}
        defaultValue={field.value}
        onChange={onChange && ((event) => onChange(event.target.value))}
        className={cn(BOX, "h-[46px]", edge(field.error))}
      />
      {hint && (
        <p id={`${field.name}-hint`} className="text-soft mt-1">
          {hint}
        </p>
      )}
    </Wrap>
  );
}

export function SelectField({
  options,
  placeholder,
  onChange,
  ...field
}: FieldProps & {
  options: Record<string, string>;
  placeholder?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <Wrap {...field}>
      <span className="relative block">
        <select
          {...about(field)}
          defaultValue={field.value ?? ""}
          onChange={onChange && ((event) => onChange(event.target.value))}
          className={cn(BOX, "h-[46px] appearance-none pr-10 text-ellipsis", edge(field.error))}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {Object.entries(options).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-[13px] right-3 size-5"
        />
      </span>
    </Wrap>
  );
}

export function AreaField({ rows = 3, ...field }: FieldProps & { rows?: number }) {
  return (
    <Wrap {...field}>
      <textarea
        {...about(field)}
        rows={rows}
        maxLength={2000}
        defaultValue={field.value}
        className={cn(BOX, "min-h-[104px] py-2.5", edge(field.error))}
      />
    </Wrap>
  );
}
