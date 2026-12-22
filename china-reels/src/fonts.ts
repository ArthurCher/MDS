import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';

export const fontsReady = Promise.all([
  loadFont({
    family: 'Unbounded',
    url: staticFile('fonts/Unbounded-wght.ttf'),
    weight: '700',
  }),
  loadFont({
    family: 'Manrope',
    url: staticFile('fonts/Manrope-wght.ttf'),
    weight: '600',
  }),
  loadFont({
    family: 'Caveat',
    url: staticFile('fonts/Caveat-wght.ttf'),
    weight: '600',
  }),
  loadFont({
    family: 'Oswald',
    url: staticFile('fonts/Oswald-wght.ttf'),
    weight: '500',
  }),
]);
