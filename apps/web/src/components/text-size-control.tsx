import { CaseSensitive } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { applyTextSize, parseTextSize, TEXT_SIZES, type TextSize } from "@/lib/text-size"

const labels: Record<TextSize, string> = {
	standard: "Standard (100%)",
	larger: "Larger (125%)",
	largest: "Largest (150%)",
}

export function TextSizeControl() {
	const [size, setSize] = useState(() => parseTextSize(document.documentElement.dataset.textSize))

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Text size"
					title="Text size"
					className="text-header-foreground hover:bg-white/10"
				>
					<CaseSensitive className="size-6" aria-hidden="true" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuRadioGroup
					value={size}
					onValueChange={(value) => {
						const next = parseTextSize(value)
						applyTextSize(next)
						setSize(next)
					}}
				>
					{TEXT_SIZES.map((value) => (
						<DropdownMenuRadioItem key={value} value={value}>
							{labels[value]}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	)
}
