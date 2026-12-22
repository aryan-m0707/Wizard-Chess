import './style.css';
import './interface.css';
import './online.css';
import './voice.css';
import { WizardChessGame } from './game/WizardChessGame';

const canvas = document.getElementById('chess-canvas') as HTMLCanvasElement;
new WizardChessGame(canvas);
