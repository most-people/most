declare module '*.png' {
  const source: import('react-native').ImageSourcePropType
  export default source
}

declare module '*.zip' {
  const source: number
  export default source
}
