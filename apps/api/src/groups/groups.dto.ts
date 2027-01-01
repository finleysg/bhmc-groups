import { ApiProperty } from "@nestjs/swagger"
import { Transform } from "class-transformer"
import { IsUUID, Length, ValidateIf } from "class-validator"

import type { users } from "../database/schema.js"

export class CreateGroupDto {
	@ApiProperty()
	@Transform(({ value }: { value: unknown }) =>
		typeof value === "string" ? value.trim().replace(/\s+/g, " ") : value,
	)
	@Length(1, 60, { message: "Enter a name for the group, up to 60 characters." })
	name!: string
}

export class LeaveGroupDto {
	@ApiProperty({
		type: String,
		nullable: true,
		description: "Who takes over. Needed when the creator leaves a group that has other members",
	})
	@ValidateIf((_, value) => value !== null)
	@IsUUID(undefined, { message: "Choose a member to take over the group." })
	successorId!: string | null
}

export class GroupSummaryDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	name!: string

	@ApiProperty()
	memberCount!: number
}

/** What members of a group can see about each other. */
export class MemberDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	name!: string

	@ApiProperty({ type: Number, nullable: true, description: "A plus handicap is negative" })
	handicapIndex!: number | null

	@ApiProperty({ type: String, nullable: true, description: "Null unless the player shares it" })
	email!: string | null

	@ApiProperty({
		type: String,
		nullable: true,
		description: "Ten digits. Null unless the player has one and shares it",
	})
	phone!: string | null
}

export class SentInvitationDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	email!: string
}

export class GroupDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	name!: string

	@ApiProperty({ description: "The member who can remove others" })
	creatorId!: string

	@ApiProperty({ type: [MemberDto] })
	members!: MemberDto[]

	@ApiProperty({
		type: [SentInvitationDto],
		description:
			"Unanswered invitations sent by this player. Other members' are left out, because the people invited haven't agreed to share their addresses",
	})
	sentInvitations!: SentInvitationDto[]
}

export class ReceivedInvitationDto {
	@ApiProperty()
	groupId!: string

	@ApiProperty()
	groupName!: string

	@ApiProperty({ description: "The name of the member who sent it" })
	invitedBy!: string
}

/** The only way to show a player to someone else, because it applies their share settings. */
export function toMember(user: typeof users.$inferSelect): MemberDto {
	return {
		id: user.id,
		// Joining a group needs a name.
		name: user.name!,
		handicapIndex: user.handicapIndex,
		email: user.shareEmail ? user.email : null,
		phone: user.sharePhone ? user.phone : null,
	}
}
