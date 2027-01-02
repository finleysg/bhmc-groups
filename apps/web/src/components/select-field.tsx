import type { ReactNode } from "react"

import { FormError } from "@/components/form-message"
import { Label } from "@/components/ui/label"

/** A list to choose from, with its label, hint, and error. */
export function SelectField({
	id,
	label,
	hint,
	error,
	value,
	onValueChange,
	children,
}: {
	id: string
	label: string
	hint?: string
	error?: string
	value: string
	onValueChange: (value: string) => void
	children: ReactNode
}) {
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id}>{label}</Label>
			<select
				id={id}
				aria-invalid={!!error}
				aria-describedby={`${id}-hint ${id}-error`}
				value={value}
				onChange={(event) => onValueChange(event.target.value)}
				className="h-10 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
			>
				{children}
			</select>
			{hint && (
				<p id={`${id}-hint`} className="text-sm text-muted-foreground">
					{hint}
				</p>
			)}
			<FormError id={`${id}-error`} message={error} />
		</div>
	)
}
