/**
 * Bash command analysis for File Guard.
 */
declare function looksLikePath(token: string): boolean;
export interface CommandAnalysis {
    command: string;
    paths: string[];
    knownSafe: boolean;
    knownFile: boolean;
}
export declare function analyseCommand(command: string): CommandAnalysis[];
export declare function getBashPaths(command: string): {
    paths: string[];
    shouldPrompt: boolean;
    reason: string;
};
export { looksLikePath };
