/** What went wrong, read aloud by screen readers when it appears. */
export function FormError({ id, message }: { id?: string; message?: string }) {
	if (!message) return null
	return (
		<p id={id} role="alert" className="border-l-4 border-destructive pl-3 text-sm font-medium">
			{message}
		</p>
	)
}
