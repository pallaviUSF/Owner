import { useEffect, useRef } from 'react'

export function FileImagePreview({ file, alt }) {
  const imageRef = useRef(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (imageRef.current) imageRef.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  return <img ref={imageRef} alt={alt} />
}
