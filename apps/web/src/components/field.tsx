import type { ReactNode } from "react"

import { FormError } from "@/components/form-message"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** A text box with its label, hint, and error. */
export function Field({
	id,
	label,
	hint,
	error,
	onValueChange,
	...input
}: Omit<React.ComponentProps<"input">, "id" | "onChange"> & {
	id: string
	label: string
	hint?: ReactNode
	error?: string
	onValueChange: (value: string) => void
}) {
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				aria-invalid={!!error}
				aria-describedby={`${id}-hint ${id}-error`}
				onChange={(event) => onValueChange(event.target.value)}
				{...input}
			/>
			{hint && (
				<p id={`${id}-hint`} className="text-sm text-muted-foreground">
					{hint}
				</p>
			)}
			<FormError id={`${id}-error`} message={error} />
		</div>
	)
}
