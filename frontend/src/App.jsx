import React from 'react';
import { Header } from './components/Header';
import { ChatPane } from './components/ChatPane';
import { FormRenderer } from './components/FormRenderer';
import { SchemaDiffPanel } from './components/SchemaDiffPanel';
import { ExportPanel } from './components/ExportPanel';
import { RawSchemaPanel } from './components/RawSchemaPanel';
import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  return (
    <div className="fb-app">
      <Header />

      <main className="fb-workspace">
        <ChatPane />

        <section
          className="fb-pane fb-renderer-pane"
          data-testid="form-renderer-pane"
          aria-label="Live Form Renderer"
        >
          <div className="fb-pane-header">
            <div>
              <h2>Live Form Preview</h2>
              <p>Updates immediately as validated JSON Schemas arrive from the backend.</p>
            </div>
          </div>

          <div className="fb-renderer-scroll">
            <ErrorBoundary>
              <FormRenderer />
            </ErrorBoundary>
            <SchemaDiffPanel />
            <ExportPanel />
            <RawSchemaPanel />
          </div>
        </section>
      </main>
    </div>
  );
}
