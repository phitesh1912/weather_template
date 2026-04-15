import { render, screen } from '@testing-library/react'
import App from './App.jsx'

describe('Weather UI', () => {
  it('renders primary weather information', () => {
    render(<App />)

    expect(screen.getByText(/feels like/i)).toBeInTheDocument()
    expect(screen.getByText(/rain next 3 hours/i)).toBeInTheDocument()
    expect(screen.getByText(/air quality index/i)).toBeInTheDocument()
    expect(screen.getByText(/wind comfort/i)).toBeInTheDocument()
    expect(screen.getByText(/outdoor comfort/i)).toBeInTheDocument()
    expect(screen.getByText(/smart city weather/i)).toBeInTheDocument()
  })
})
