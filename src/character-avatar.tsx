import type { Character } from './types'

export function CharacterAvatar({ character, className }: { character: Character; className: string }) {
  const imported = character.extensions?.importedCard
  const image = imported && typeof imported === 'object'
    ? (imported as Record<string, unknown>).avatarImage
    : null
  return <div className={className}>{typeof image === 'string' && image.startsWith('data:image/')
    ? <img src={image} alt={character.name} />
    : character.avatar}</div>
}
