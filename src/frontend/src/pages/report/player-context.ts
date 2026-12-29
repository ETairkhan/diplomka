import { createContext, useContext } from "react";
import type { Transcript } from "@/api/lessons";

export interface Moment {
    ms: number;
    text: string;
}

interface PlayerState {
    moment?: Moment;
    // Without a recording a moment of the lesson can only be read.
    play?: (moment: Moment) => void;
    transcript?: Transcript;
}

export const PlayerContext = createContext<PlayerState>({});

export function usePlayer(): PlayerState {
    return useContext(PlayerContext);
}
