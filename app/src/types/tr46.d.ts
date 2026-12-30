declare module 'tr46' {
  interface Tr46Options {
    checkHyphens?: boolean
    checkBidi?: boolean
    checkJoiners?: boolean
    useSTD3ASCIIRules?: boolean
    verifyDNSLength?: boolean
  }
  const tr46: {
    toASCII(domain: string, options?: Tr46Options): string | null
    toUnicode(
      domain: string,
      options?: Tr46Options
    ): { domain: string; error: boolean }
  }
  export default tr46
}
