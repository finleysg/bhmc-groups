# BHMC Groups

I want an app (mobile-first website, ~~iphone app, android app~~) to track a weekly golf game among 8-24 players (the number range is not exact). The app will orchestrate the following activities.

1. Create a group and invite players
	 - Group name must be unique
	 - Players are invited by email
	 - Password-less authentication
	 - Players only have access to groups where they have accepted an invitation
	 - Eventually I will want the ability to monetize this by charging a fee per invitation, but this initial version will waive all fees.
2. Players can manage their account
	 - Name
	 - Email
	 - Phone
	 - Current handicap index (NOTE: there will not be an integration with the GHIN api)
	 - ~~Contact preference: email or text~~
	 - Access to their individual score history
3. Create a game
	- Any group member can organize a game - there are no admins
	- Each game needs a date and course
	- The system will generate a unique name for the game
	- The course for the day must be selected (implies we have a separate setup section to create courses and tees)
	- Each game needs a format - we will need the ability to define formats and make them selectable by name. See the list of initially supported formats below.
	- Optionally add an buy-in amount for the game and the percent allocated to each place paid
	- Add one or more side games (optional). See the list of initially supported side games below.
	- Optionally add a buy-in amount for each side game.
	- Optionally send a game invitation and players respond to the invitation: IN or OUT. If IN, tell the organizer the tee preference, your current handicap index, and optional notes.
	- Players can also go directly to the group in the app to indicate if they are IN or OUT for each upcoming game defined for that group
	- The organizer can optionally limit how many to accept (first come, first served) and a deadline for joining a game
	- The organizer can optionally add players on their behalf
	- The organizer can optionally adjust player index for any game
	- Players can enter their most current index before a game
4. Create pairings
	- The organizer should be able to create pairings
	- Optionally the pairings can be created by the system: randomly or ABCD by index
	- The organizer should be able to rearrange players as needed
	- Pairings should include a start time (tee time)
	- Players should be able to easily find the game and their pairing since one player will be keeping score for the group
	- Pairings can be adjusted at any time, even after play has started
	- Handicap indexes and tee selection can be adjusted at any time, even after play has started
5. Enter scores
	- During play, each pairing will have a single score keeper
	- The app should make scoring as easy as possible
	- Score entry is often in the bright summer sunshine, so sufficiently large text and good contrast is important on these screens
	- Player phones may lose connection - we need to use service workers to be resilient to connection issues
	- Players will want an option to see how other players are doing, so a leaderboard option will be needed
	- Players will want the ability to easily toggle between scoring and the leaderboard
	- Scores can be edited until the organizer closes scoring to finalize the leaderboard
	- If buy-ins were entered calculate the winnings when the leaderboard is finalized
	- Allow the organizer to adjust scores and recalculate the leaderboard after scoring is closed
6. Side Bets
	- Players might have a side bet with other players
	- We will only support nassau-style match play side bets to start
	- From the leaderboard, a user selects two players and requests a side bet calculation and the app will tell the user who won (front, back, total)
7. History
     - Once a leaderboard has been closed, the game is readonly
     - Players can see all games in the groups to which they have been invited and accepted
     - Players can see their scoring history
8. Course Management
     - Course definitions are available to all groups and users
     - The group that created a course definition can edit it - readonly to everyone else
     - A course definition can be copied and renamed
     - A definition includes course name, tees, tee ratings, tee slopes, holes, hole pars, and hole handicaps
9. Formats
     - Formats will be selectable, but not something users can create. They are always pre-defined.
     - Tie breaking is selectable: hardest to easiest holes, last 9|6|3|1, or no tie break.
     - Users can submit format ideas to the system admin (me).
10. Side Games
     - Like formats, these are selectable, but not something users can create.

## Standard Formats
### Individual
Low total (net or gross)
Stableford
Chicago 39

### Two-player Teams
Best ball - aka fourball
Scramble
Pinehurst
Modified alternate shot - aka greensomes
True alternate shot - aka foursomes

*NOTE: enable net or gross as a variant on all two-man games*

### Four-player Teams
Two of four
Three of four
Cha cha cha
Lone ranger
Scramble
Shamble

*NOTE: enable net or gross as a variant on all four-man games*
*NOTE: missing 4th can be settled with a blind or a snake*

## Custom Formats
### The Lawler
This is a three-of-four ABCD team game, net scoring. 
Front nine winner, back nine winner, 18 hole winner.
Skins
Proxies
There is a $10 buy in. $2 to the each pot: front nine, back nine, 18, skins, and proxies.
A snake is used for the 4th score if a team is missing a player
### B Squad
TBD
### The Amateurs
This is a two day Stableford event 
Players can play day 1, day 2, or both
Each day also has a net skins with validation

## Side Games
Skins (gross or net)
Canadien Skins
Skins with validation (gross or net)
Deuces (gross or net)
Proxies

## Custom Side Games
The Amateurs (two-day total)