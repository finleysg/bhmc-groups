import { SelectField } from "@/components/select-field"
import type { TeeChoice } from "@/lib/api"
import { formatTee } from "@/lib/game-format"

/** Chooses one of a course's rated tees. Shows nothing chosen if the tee isn't one of them. */
export function TeeSelect({
	tees,
	value,
	onValueChange,
	...field
}: {
	id: string
	label: string
	hint?: string
	error?: string
	tees: TeeChoice[]
	value: TeeChoice | null
	onValueChange: (value: TeeChoice | null) => void
}) {
	const index = value ? tees.findIndex((tee) => formatTee(tee) === formatTee(value)) : -1
	return (
		<SelectField
			{...field}
			value={index === -1 ? "" : String(index)}
			onValueChange={(value) => onValueChange(value === "" ? null : tees[Number(value)])}
		>
			<option value="">Choose a tee</option>
			{tees.map((tee, i) => (
				<option key={formatTee(tee)} value={i}>
					{formatTee(tee)}
				</option>
			))}
		</SelectField>
	)
}
