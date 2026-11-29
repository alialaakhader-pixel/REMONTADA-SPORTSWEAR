import React from 'react';
import { createRoot } from 'react-dom/client';
import PosApp from '../../src/pos/TabletPos';
import '../../src/pos/pos.css';

createRoot(document.getElementById('root')).render(<PosApp />);
