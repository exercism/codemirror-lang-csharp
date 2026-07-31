// lezer-generator writes parser.terms.js next to the parser it generates. Only
// the terms the external tokenizers produce are declared here; the rest of the
// file is the parser's own business.
export declare const LineComment: number
export declare const BlockComment: number
export declare const DocComment: number
export declare const StringStart: number
export declare const StringContent: number
export declare const StringEnd: number
export declare const VerbatimStart: number
export declare const VerbatimContent: number
export declare const VerbatimEnd: number
export declare const InterpolatedStart: number
export declare const InterpolatedContent: number
export declare const InterpolatedEnd: number
export declare const VerbatimInterpolatedStart: number
export declare const VerbatimInterpolatedContent: number
export declare const VerbatimInterpolatedEnd: number
export declare const RawString: number
export declare const Escape: number
export declare const InterpolationOpen: number
export declare const FormatSpec: number
