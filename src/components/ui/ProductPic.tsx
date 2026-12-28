/** Фото товара. Без фото показывает первую букву названия. */
export function ProductPic({ src, name, size = 60 }: { src?: string; name: string; size?: number }) {
  const box = { width: size, height: size }
  if (src) return <img className="pic" src={src} alt="" style={box} />
  return <span className="pic" style={{ ...box, fontSize: size * 0.4 }} aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
}
