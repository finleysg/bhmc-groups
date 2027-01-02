import { type SubmitEvent, useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { Field } from "@/components/field"
import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { api, errorMessage, type Group, type Member, OFFLINE_MESSAGE } from "@/lib/api"
import { formatIndex, formatPhone } from "@/lib/profile-format"
import { useRequest } from "@/lib/use-request"
import { GamesCard } from "@/pages/group-games"

type Loaded =
	{ status: "loading" } | { status: "failed"; message: string } | { status: "loaded"; group: Group }

async function loadGroup(groupId: string): Promise<Loaded> {
	try {
		const { data, error } = await api.GET("/api/groups/{groupId}", {
			params: { path: { groupId } },
		})
		if (data) return { status: "loaded", group: data }
		return { status: "failed", message: errorMessage(error) }
	} catch {
		return { status: "failed", message: OFFLINE_MESSAGE }
	}
}

export function GroupPage({ playerId }: { playerId: string }) {
	const { groupId } = useParams() as { groupId: string }
	// The key starts over for another group, so the last one never shows under the new address.
	return <GroupLoader key={groupId} groupId={groupId} playerId={playerId} />
}

function GroupLoader({ groupId, playerId }: { groupId: string; playerId: string }) {
	const [loaded, setLoaded] = useState<Loaded>({ status: "loading" })
	const reload = () => void loadGroup(groupId).then(setLoaded)

	useEffect(() => {
		void loadGroup(groupId).then(setLoaded)
	}, [groupId])

	if (loaded.status === "loading") return <p role="status">Loading…</p>
	if (loaded.status === "failed") {
		return (
			<div className="flex flex-col items-start gap-4">
				<FormError message={loaded.message} />
				<Button onClick={reload}>Try again</Button>
				<Link to="/" className="font-medium text-primary underline">
					Your groups
				</Link>
			</div>
		)
	}

	const { group } = loaded
	const props = {
		group,
		playerId,
		onChange: (group: Group) => setLoaded({ status: "loaded", group }),
	}
	return (
		<div className="flex max-w-md flex-col gap-4">
			<h1 className="text-2xl font-bold break-words text-primary">{group.name}</h1>
			<GamesCard groupId={group.id} />
			<MembersCard {...props} />
			<InviteCard {...props} />
			<LeaveCard {...props} onStale={reload} />
		</div>
	)
}

interface Props {
	group: Group
	playerId: string
	onChange: (group: Group) => void
}

function MembersCard({ group, playerId, onChange }: Props) {
	const { busy, error, run } = useRequest()

	async function remove({ id, name }: Member) {
		if (!window.confirm(`Remove ${name} from ${group.name}?`)) return
		await run(async () => {
			const { data, error } = await api.DELETE("/api/groups/{groupId}/members/{memberId}", {
				params: { path: { groupId: group.id, memberId: id } },
			})
			if (!data) return errorMessage(error)
			onChange(data)
		})
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Members</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-3">
				<FormError message={error} />
				<ul className="flex flex-col divide-y">
					{group.members.map((member) => (
						<li
							key={member.id}
							className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
						>
							<div className="min-w-0">
								<p className="font-semibold break-words">
									{member.name}
									{member.id === playerId && " (you)"}
								</p>
								<p className="text-sm text-muted-foreground">
									{member.handicapIndex === null
										? "No index"
										: `Index ${formatIndex(member.handicapIndex)}`}
									{member.id === group.creatorId && " · Runs the group"}
								</p>
								{member.email && (
									<a
										href={`mailto:${member.email}`}
										className="block py-1 text-sm break-all text-primary underline"
									>
										{member.email}
									</a>
								)}
								{member.phone && (
									<a
										href={`tel:+1${member.phone}`}
										className="block py-1 text-sm text-primary underline"
									>
										{formatPhone(member.phone)}
									</a>
								)}
							</div>
							{playerId === group.creatorId && member.id !== playerId && (
								<Button
									variant="outline"
									aria-label={`Remove ${member.name}`}
									disabled={busy}
									onClick={() => void remove(member)}
								>
									Remove
								</Button>
							)}
						</li>
					))}
				</ul>
			</CardContent>
		</Card>
	)
}

function InviteCard({ group, onChange }: Props) {
	const [email, setEmail] = useState("")
	const [notice, setNotice] = useState<string>()
	const { busy, error, run } = useRequest()

	async function invite(event: SubmitEvent) {
		event.preventDefault()
		setNotice(undefined)
		const invited = await run(async () => {
			const { data, error } = await api.POST("/api/groups/{groupId}/invitations", {
				params: { path: { groupId: group.id } },
				body: { email },
			})
			if (!data) return errorMessage(error)
			onChange(data)
		})
		if (invited) {
			setNotice(`Invited ${email.trim()}.`)
			setEmail("")
		}
	}

	async function cancel(invitationId: string) {
		setNotice(undefined)
		await run(async () => {
			const { data, error } = await api.DELETE("/api/groups/{groupId}/invitations/{invitationId}", {
				params: { path: { groupId: group.id, invitationId } },
			})
			if (!data) return errorMessage(error)
			onChange(data)
		})
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Invite a player</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<form className="flex flex-col gap-4" noValidate onSubmit={(event) => void invite(event)}>
					<Field
						id="invite-email"
						label="Email"
						hint="They join by signing in with this address."
						type="email"
						autoComplete="off"
						value={email}
						onValueChange={setEmail}
						error={error}
					/>
					<Button type="submit" size="lg" className="self-start" disabled={busy}>
						Send invitation
					</Button>
				</form>
				<p role="status" className="text-sm break-words empty:hidden">
					{notice}
				</p>
				{group.sentInvitations.length > 0 && (
					<section aria-labelledby="sent-invitations">
						<h3 id="sent-invitations" className="text-sm font-semibold">
							Waiting for an answer
						</h3>
						<p className="text-sm text-muted-foreground">Only you can see the ones you sent.</p>
						<ul className="divide-y">
							{group.sentInvitations.map(({ id, email }) => (
								<li key={id} className="flex items-center justify-between gap-4 py-2">
									<span className="min-w-0 text-sm break-all">{email}</span>
									<Button
										variant="outline"
										aria-label={`Cancel the invitation to ${email}`}
										disabled={busy}
										onClick={() => void cancel(id)}
									>
										Cancel
									</Button>
								</li>
							))}
						</ul>
					</section>
				)}
			</CardContent>
		</Card>
	)
}

function LeaveCard({ group, playerId, onStale }: Props & { onStale: () => void }) {
	const navigate = useNavigate()
	const [successorId, setSuccessorId] = useState("")
	const { busy, error, run } = useRequest()

	const others = group.members.filter(({ id }) => id !== playerId)
	const needsSuccessor = playerId === group.creatorId && others.length > 0
	// They may have left since they were chosen.
	const successor = others.find(({ id }) => id === successorId)

	async function leave(event: SubmitEvent) {
		event.preventDefault()
		if (!window.confirm(`Leave ${group.name}?`)) return
		const left = await run(async () => {
			const { response, error } = await api.POST("/api/groups/{groupId}/leave", {
				params: { path: { groupId: group.id } },
				body: { successorId: (needsSuccessor && successor?.id) || null },
			})
			return response.ok ? undefined : errorMessage(error)
		})
		if (left) await navigate("/")
		// Someone may have joined or left, which changes who can take over.
		else onStale()
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Leave the group</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<form className="flex flex-col gap-4" onSubmit={(event) => void leave(event)}>
					<p className="text-sm">
						{others.length > 0
							? "You'll need a new invitation to come back. Invitations you sent that are still waiting are cancelled."
							: "You're the only member, so this closes the group for good."}
					</p>
					{needsSuccessor && (
						<div className="flex flex-col gap-2">
							<Label htmlFor="successor">Who takes over?</Label>
							<select
								id="successor"
								required
								value={successor?.id ?? ""}
								onChange={(event) => setSuccessorId(event.target.value)}
								className="h-10 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
							>
								<option value="">Choose a member</option>
								{others.map(({ id, name }) => (
									<option key={id} value={id}>
										{name}
									</option>
								))}
							</select>
							<p className="text-sm text-muted-foreground">They will be able to remove members.</p>
						</div>
					)}
					<FormError message={error} />
					<Button type="submit" variant="outline" className="self-start" disabled={busy}>
						Leave group
					</Button>
				</form>
			</CardContent>
		</Card>
	)
}
