import './style.css';
import { WizardChessGame } from './game/WizardChessGame';

const canvas = document.getElementById('chess-canvas') as HTMLCanvasElement;
new WizardChessGame(canvas);
